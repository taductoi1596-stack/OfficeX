import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { CollaborationService } from './collaboration.service';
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

      this.collaborationService.registerUser(client.id, payload.sub);
      
      // Notify successful connection
      client.emit('connected', { userId: payload.sub });
    } catch (err) {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.collaborationService.unregisterUser(client.id);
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
    
    // Broadcast to others in the room
    client.to(`doc-${documentId}`).emit('user-joined', { socketId: client.id });
    return { event: 'join-success', data: { documentId } };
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
    client.to(`doc-${payload.documentId}`).emit('cursor-update', {
      socketId: client.id,
      position: payload.position,
    });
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
    // In a real OT/CRDT implementation, we would validate and transform here
    client.to(`doc-${payload.documentId}`).emit('document-changed', {
      socketId: client.id,
      changes: payload.changes,
    });
  }
}
