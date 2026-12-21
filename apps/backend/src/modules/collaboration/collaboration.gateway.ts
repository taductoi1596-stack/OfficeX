import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { CollaborationService, CrdtUpdatePayload, isForbiddenKey } from './collaboration.service';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import { Permission } from '@prisma/client';

@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGINS
      ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
      : ['http://localhost:5173', 'http://localhost:3000'],
    credentials: true,
  },
  namespace: '/collaboration',
})
export class CollaborationGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly collaborationService: CollaborationService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token = client.handshake.auth.token || client.handshake.headers['authorization']?.split(' ')[1];
      if (!token) {
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token);
      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      const role = String(user?.role || '').toUpperCase();
      const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
      const status = String(user?.licenseStatus || '').toUpperCase();
      const expMs = user?.expiresAt instanceof Date ? user.expiresAt.getTime() : 0;
      if (!user || !user.isActive || (!isAdmin && (status !== 'APPROVED' || expMs <= Date.now()))) {
        client.disconnect();
        return;
      }

      this.collaborationService.registerUser(
        client.id,
        payload.sub,
        user.displayName || user.email?.split('@')[0],
      );

      client.emit('connected', { userId: payload.sub });
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const leftDocs = this.collaborationService.unregisterUser(client.id);
    for (const docId of leftDocs) {
      client.to(`doc-${docId}`).emit('user-left', { socketId: client.id });
    }
  }

  @SubscribeMessage('join-document')
  async handleJoinDocument(client: Socket, documentId: string) {
    const userId = this.collaborationService.getUserId(client.id);
    if (!userId || !documentId || typeof documentId !== 'string') {
      return { event: 'join-error', data: { message: 'Unauthorized or invalid documentId' } };
    }
    const collab = await this.prisma.collaboration.findUnique({
      where: { documentId_userId: { documentId, userId } },
      include: { document: { select: { isDeleted: true } } },
    });
    if (!collab || collab.document?.isDeleted) {
      return { event: 'join-error', data: { message: 'Forbidden: no access to document' } };
    }
    client.join(`doc-${documentId}`);
    this.collaborationService.joinDocument(client.id, documentId);

    const snapshot = this.collaborationService.getCrdtSnapshot(documentId);
    const meta = this.collaborationService.getUserMeta(client.id);
    client.to(`doc-${documentId}`).emit('user-joined', {
      socketId: client.id,
      userId,
      displayName: meta?.displayName,
      color: meta?.color,
    });
    return { event: 'join-success', data: { documentId, snapshot } };
  }

  @SubscribeMessage('leave-document')
  handleLeaveDocument(client: Socket, documentId: string) {
    client.leave(`doc-${documentId}`);
    this.collaborationService.leaveDocument(client.id, documentId);
    client.to(`doc-${documentId}`).emit('user-left', { socketId: client.id });
  }

  @SubscribeMessage('cursor-move')
  handleCursorMove(client: Socket, payload: { documentId: string; position: any }) {
    if (!payload?.documentId || !this.collaborationService.isInDocument(client.id, payload.documentId)) {
      return;
    }
    const presence = this.collaborationService.updatePresence(
      client.id,
      payload.documentId,
      payload.position,
    );
    client.to(`doc-${payload.documentId}`).emit('cursor-update', {
      socketId: client.id,
      position: payload.position,
      ...(presence ? { displayName: presence.displayName, color: presence.color } : {}),
    });
  }

  @SubscribeMessage('crdt-sync')
  handleCrdtSync(client: Socket, documentId: string) {
    if (!documentId || !this.collaborationService.isInDocument(client.id, documentId)) {
      return { event: 'crdt-error', data: { message: 'Forbidden' } };
    }
    return { event: 'crdt-snapshot', data: this.collaborationService.getCrdtSnapshot(documentId) };
  }

  @SubscribeMessage('crdt-update')
  async handleCrdtUpdate(
    client: Socket,
    payload: { documentId: string; updates: CrdtUpdatePayload[] },
  ) {
    const userId = this.collaborationService.getUserId(client.id);
    if (!userId || !payload?.documentId || !this.collaborationService.isInDocument(client.id, payload.documentId)) {
      return { event: 'update-error', data: { message: 'Forbidden' } };
    }
    const collab = await this.prisma.collaboration.findUnique({
      where: { documentId_userId: { documentId: payload.documentId, userId } },
    });
    if (!collab || (collab.permission !== Permission.WRITE && collab.permission !== Permission.OWNER)) {
      return { event: 'update-error', data: { message: 'Read-only access' } };
    }
    if (!Array.isArray(payload.updates) || payload.updates.length === 0) {
      return { event: 'update-error', data: { message: 'Empty updates' } };
    }

    const { applied, state } = this.collaborationService.applyCrdtUpdates(
      payload.documentId,
      payload.updates.slice(0, 100),
      userId,
    );

    if (applied.length > 0) {
      client.to(`doc-${payload.documentId}`).emit('crdt-changed', {
        docId: payload.documentId,
        socketId: client.id,
        lamport: state.lamport,
        updates: applied,
      });
    }
    return {
      event: 'crdt-ack',
      data: { docId: payload.documentId, lamport: state.lamport, appliedCount: applied.length },
    };
  }

  @SubscribeMessage('document-update')
  async handleDocumentUpdate(client: Socket, payload: { documentId: string; changes: any }) {
    const userId = this.collaborationService.getUserId(client.id);
    if (!userId || !payload?.documentId || !this.collaborationService.isInDocument(client.id, payload.documentId)) {
      return { event: 'update-error', data: { message: 'Forbidden' } };
    }
    const collab = await this.prisma.collaboration.findUnique({
      where: { documentId_userId: { documentId: payload.documentId, userId } },
    });
    if (!collab || (collab.permission !== Permission.WRITE && collab.permission !== Permission.OWNER)) {
      return { event: 'update-error', data: { message: 'Read-only access' } };
    }

    // Merge into CRDT map when payload is a plain object so late joiners converge too
    let sanitizedChanges: any = payload.changes;
    if (payload.changes && typeof payload.changes === 'object' && !Array.isArray(payload.changes)) {
      const safeChanges: Record<string, any> = {};
      const updates: CrdtUpdatePayload[] = [];
      for (const [field, value] of Object.entries(payload.changes)) {
        if (isForbiddenKey(field)) continue;
        safeChanges[field] = value;
        updates.push({
          field,
          value,
          clock: 0,
          actor: userId,
        });
      }
      sanitizedChanges = safeChanges;
      const { applied, state } = this.collaborationService.applyCrdtUpdates(
        payload.documentId,
        updates.slice(0, 100),
        userId,
      );
      if (applied.length > 0) {
        client.to(`doc-${payload.documentId}`).emit('crdt-changed', {
          docId: payload.documentId,
          socketId: client.id,
          lamport: state.lamport,
          updates: applied,
        });
      }
    }

    client.to(`doc-${payload.documentId}`).emit('document-changed', {
      socketId: client.id,
      changes: sanitizedChanges,
    });
  }
}
