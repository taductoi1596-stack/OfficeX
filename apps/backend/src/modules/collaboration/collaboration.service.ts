import { Injectable } from '@nestjs/common';

export interface CrdtFieldEntry {
  value: any;
  clock: number;
  actor: string;
  updatedAt: number;
}

export interface CrdtDocumentState {
  docId: string;
  lamport: number;
  fields: Record<string, CrdtFieldEntry>;
}

export interface CollaboratorPresence {
  socketId: string;
  userId: string;
  displayName?: string;
  color?: string;
  cursor?: any;
  updatedAt: number;
}

export interface CrdtUpdatePayload {
  field: string;
  value: any;
  clock: number;
  actor: string;
}

const PRESENCE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];
export const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const MAX_FIELDS_PER_DOC = 500;
export const MAX_UPDATE_VALUE_BYTES = 128 * 1024; // 128 KB

export function isForbiddenKey(key: string): boolean {
  return FORBIDDEN_KEYS.has(key);
}

function getSerializedByteSize(value: unknown): number | null {
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return 0;
    return Buffer.byteLength(serialized, 'utf8');
  } catch {
    return null;
  }
}

@Injectable()
export class CollaborationService {
  private activeUsers = new Map<string, string>(); // socketId -> userId
  private userMeta = new Map<string, { displayName: string; color: string }>(); // socketId -> meta
  private documentRooms = new Map<string, Set<string>>(); // documentId -> Set of socketIds
  private crdtDocs = new Map<string, CrdtDocumentState>(); // documentId -> LWW-Map CRDT state
  private docPresence = new Map<string, Map<string, CollaboratorPresence>>(); // documentId -> socketId -> presence

  registerUser(socketId: string, userId: string, displayName?: string) {
    this.activeUsers.set(socketId, userId);
    const color = PRESENCE_COLORS[Math.abs(this.hashString(userId)) % PRESENCE_COLORS.length];
    this.userMeta.set(socketId, {
      displayName: displayName?.trim() || 'Thành viên',
      color,
    });
  }

  private hashString(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) | 0;
    }
    return h;
  }

  unregisterUser(socketId: string): string[] {
    this.activeUsers.delete(socketId);
    this.userMeta.delete(socketId);
    const leftDocs: string[] = [];
    for (const [docId, sockets] of this.documentRooms.entries()) {
      if (sockets.delete(socketId)) {
        leftDocs.push(docId);
      }
      this.docPresence.get(docId)?.delete(socketId);
      if (sockets.size === 0) {
        this.documentRooms.delete(docId);
        this.docPresence.delete(docId);
        this.crdtDocs.delete(docId);
      }
    }
    return leftDocs;
  }

  getUserId(socketId: string): string | undefined {
    return this.activeUsers.get(socketId);
  }

  getUserMeta(socketId: string) {
    return this.userMeta.get(socketId);
  }

  isInDocument(socketId: string, documentId: string): boolean {
    return Boolean(this.documentRooms.get(documentId)?.has(socketId));
  }

  joinDocument(socketId: string, documentId: string) {
    if (!this.documentRooms.has(documentId)) {
      this.documentRooms.set(documentId, new Set());
    }
    this.documentRooms.get(documentId)!.add(socketId);
    const userId = this.activeUsers.get(socketId) || '';
    const meta = this.userMeta.get(socketId);
    if (!this.docPresence.has(documentId)) {
      this.docPresence.set(documentId, new Map());
    }
    this.docPresence.get(documentId)!.set(socketId, {
      socketId,
      userId,
      displayName: meta?.displayName || 'Thành viên',
      color: meta?.color || PRESENCE_COLORS[0],
      updatedAt: Date.now(),
    });
  }

  leaveDocument(socketId: string, documentId: string) {
    const room = this.documentRooms.get(documentId);
    if (room) {
      room.delete(socketId);
      this.docPresence.get(documentId)?.delete(socketId);
      if (room.size === 0) {
        this.documentRooms.delete(documentId);
        this.docPresence.delete(documentId);
        this.crdtDocs.delete(documentId);
      }
    }
  }

  updatePresence(socketId: string, documentId: string, cursor: any): CollaboratorPresence | null {
    if (!this.isInDocument(socketId, documentId)) return null;
    const map = this.docPresence.get(documentId);
    const existing = map?.get(socketId);
    if (!existing) return null;
    const updated: CollaboratorPresence = {
      ...existing,
      cursor,
      updatedAt: Date.now(),
    };
    map!.set(socketId, updated);
    return updated;
  }

  getPresence(documentId: string): CollaboratorPresence[] {
    return Array.from(this.docPresence.get(documentId)?.values() || []);
  }

  // Deterministic LWW-Element-Map CRDT merge: resolves concurrent edits via (lamportClock, actorId)
  getOrCreateCrdtDoc(documentId: string): CrdtDocumentState {
    let state = this.crdtDocs.get(documentId);
    if (!state) {
      state = { docId: documentId, lamport: 0, fields: Object.create(null) as Record<string, CrdtFieldEntry> };
      this.crdtDocs.set(documentId, state);
    }
    return state;
  }

  hasCrdtDoc(documentId: string): boolean {
    return this.crdtDocs.has(documentId);
  }

  applyCrdtUpdates(
    documentId: string,
    updates: CrdtUpdatePayload[],
    fallbackActor: string,
  ): { applied: CrdtUpdatePayload[]; state: CrdtDocumentState } {
    const state = this.getOrCreateCrdtDoc(documentId);
    const applied: CrdtUpdatePayload[] = [];
    let fieldCount = Object.keys(state.fields).length;

    for (const upd of updates) {
      if (!upd || typeof upd.field !== 'string') continue;
      const field = upd.field;
      if (!field.trim() || field.length > 200 || isForbiddenKey(field)) {
        continue;
      }
      const byteSize = getSerializedByteSize(upd.value);
      if (byteSize === null || byteSize > MAX_UPDATE_VALUE_BYTES) {
        continue;
      }
      const hasExisting = Object.prototype.hasOwnProperty.call(state.fields, field);
      if (!hasExisting && fieldCount >= MAX_FIELDS_PER_DOC) {
        continue;
      }
      const actor = typeof upd.actor === 'string' && upd.actor.trim() ? upd.actor.trim() : fallbackActor;
      const incomingClock = Number.isFinite(upd.clock) && upd.clock > 0 ? Math.floor(upd.clock) : state.lamport + 1;
      const existing = hasExisting ? state.fields[field] : undefined;
      const wins =
        !existing ||
        incomingClock > existing.clock ||
        (incomingClock === existing.clock && actor.localeCompare(existing.actor) > 0);

      if (wins) {
        state.lamport = Math.max(state.lamport, incomingClock);
        state.fields[field] = {
          value: upd.value,
          clock: incomingClock,
          actor,
          updatedAt: Date.now(),
        };
        if (!hasExisting) fieldCount++;
        applied.push({ field, value: upd.value, clock: incomingClock, actor });
      }
    }

    return { applied, state };
  }

  getCrdtSnapshot(documentId: string) {
    const state = this.getOrCreateCrdtDoc(documentId);
    return {
      docId: state.docId,
      lamport: state.lamport,
      fields: state.fields,
      presence: this.getPresence(documentId),
    };
  }
}
