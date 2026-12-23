import { injectable } from 'tsyringe';
import { ipcMain } from 'electron';
import { ApiGatewayService } from './api-gateway.service';
import { ILogger } from '../../interfaces/ILogger';

const FORBIDDEN_PAYLOAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CREATE_DOC_ALLOWED_KEYS = ['title', 'type', 'content', 'workspaceId'] as const;
const UPDATE_DOC_ALLOWED_KEYS = ['title', 'content', 'fileKey'] as const;

function sanitizePayload(source: any, allowedKeys: readonly string[]): Record<string, any> | null {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return null;
  }
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_PAYLOAD_KEYS.has(key)) {
      return null;
    }
  }
  const clean: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (FORBIDDEN_PAYLOAD_KEYS.has(key)) continue;
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      clean[key] = source[key];
    }
  }
  return clean;
}

function unwrapApiData(result: any): any {
  if (result && typeof result === 'object' && 'success' in result && 'data' in result) {
    return result.data;
  }
  return result;
}

function extractApiError(error: any, fallback: string): { message: string; statusCode?: number } {
  const statusCode =
    typeof error?.statusCode === 'number'
      ? error.statusCode
      : typeof error?.status === 'number'
      ? error.status
      : typeof error?.response?.status === 'number'
      ? error.response.status
      : undefined;
  const rawMessage = error?.message ?? error?.error;
  const message = Array.isArray(rawMessage)
    ? rawMessage.join(', ')
    : typeof rawMessage === 'string' && rawMessage.trim()
    ? rawMessage.trim()
    : fallback;
  return { message, statusCode };
}

@injectable()
export class ApiIpcHandler {
  constructor(
    private apiGateway: ApiGatewayService,
    private logger: ILogger
  ) {}

  public registerHandlers() {
    this.logger.info('Registering API IPC Handlers');

    ipcMain.handle('api:auth:login', async (_, payload: any) => {
      try {
        const email = typeof payload?.email === 'string' ? payload.email.trim() : '';
        const password = typeof payload?.password === 'string' ? payload.password : '';
        if (!email || !password) {
          return { success: false, message: 'Email and password are required' };
        }
        const myEpoch = this.apiGateway.bumpAuthEpoch();
        const result = await this.apiGateway.api.auth.login(email, password);
        const unwrapped = unwrapApiData(result) || {};
        const { accessToken, refreshToken, user } = unwrapped;
        if (accessToken && refreshToken) {
          const applied = this.apiGateway.setTokensIfEpoch(accessToken, refreshToken, myEpoch, user);
          if (!applied) {
            return { success: false, message: 'Phiên đăng nhập đã bị hủy hoặc thay đổi.' };
          }
        }
        return { success: true, user };
      } catch (error: any) {
        this.logger.error('Login failed via IPC', error);
        const { message, statusCode } = extractApiError(error, 'Login failed');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:list', async () => {
      try {
        const result = await this.apiGateway.api.documents.findAll();
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        const { message, statusCode } = extractApiError(error, 'Failed to list documents');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:create', async (_, payload: any) => {
      const cleanData = sanitizePayload(payload, CREATE_DOC_ALLOWED_KEYS);
      if (!cleanData) {
        return { success: false, message: 'Invalid document payload' };
      }
      try {
        const result = await this.apiGateway.api.documents.create(cleanData);
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        this.logger.error('Create document failed via IPC', error);
        const { message, statusCode } = extractApiError(error, 'Failed to create document');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:get', async (_, idOrPayload: any) => {
      const id = typeof idOrPayload === 'string' ? idOrPayload : idOrPayload?.id;
      if (!id || typeof id !== 'string') {
        return { success: false, message: 'Invalid document ID' };
      }
      try {
        const result = await this.apiGateway.api.documents.findOne(id);
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        this.logger.error('Get document failed via IPC', error);
        const { message, statusCode } = extractApiError(error, 'Failed to load document');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:delete', async (_, idOrPayload: any) => {
      const id = typeof idOrPayload === 'string' ? idOrPayload : idOrPayload?.id;
      if (!id || typeof id !== 'string') {
        return { success: false, message: 'Invalid document ID' };
      }
      try {
        const result = await this.apiGateway.api.documents.delete(id);
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        this.logger.error('Delete document failed via IPC', error);
        const { message, statusCode } = extractApiError(error, 'Failed to delete document');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:auth:status', async () => {
      return {
        success: true,
        authenticated: this.apiGateway.hasSession(),
        user: this.apiGateway.getCurrentUser() || null,
      };
    });

    ipcMain.handle('api:auth:logout', async () => {
      const rt = this.apiGateway.getRefreshToken();
      this.apiGateway.bumpAuthEpoch();
      if (rt) {
        try {
          await this.apiGateway.api.auth.logout(rt);
        } catch {
          // best-effort logout
        }
      }
      this.apiGateway.clearTokens();
      return { success: true };
    });

    ipcMain.handle('api:documents:update', async (_, payload: any) => {
      const id = typeof payload?.id === 'string' ? payload.id : '';
      if (!id) {
        return { success: false, message: 'Invalid document ID' };
      }
      const data = sanitizePayload(payload, UPDATE_DOC_ALLOWED_KEYS);
      if (!data) {
        return { success: false, message: 'Invalid document update payload' };
      }
      try {
        const result = await this.apiGateway.api.documents.update(id, data);
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        this.logger.error('Update document failed via IPC', error);
        const { message, statusCode } = extractApiError(error, 'Failed to update document');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:collaborators', async (_, idOrPayload: any) => {
      const id = typeof idOrPayload === 'string' ? idOrPayload : idOrPayload?.id;
      if (!id || typeof id !== 'string') {
        return { success: false, message: 'Invalid document ID' };
      }
      try {
        const result = await this.apiGateway.api.documents.getCollaborators(id);
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        const { message, statusCode } = extractApiError(error, 'Failed to list collaborators');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:share', async (_, payload: any) => {
      const id = typeof payload?.id === 'string' ? payload.id : '';
      const email = typeof payload?.email === 'string' ? payload.email.trim() : '';
      const role = payload?.role === 'EDITOR' ? 'EDITOR' : 'VIEWER';
      if (!id || !email) {
        return { success: false, message: 'Document ID and email are required' };
      }
      try {
        const result = await this.apiGateway.api.documents.share(id, { email, role });
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        const { message, statusCode } = extractApiError(error, 'Failed to share document');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });

    ipcMain.handle('api:documents:removeCollaborator', async (_, payload: any) => {
      const id = typeof payload?.id === 'string' ? payload.id : '';
      const targetUserId = typeof payload?.targetUserId === 'string' ? payload.targetUserId : '';
      if (!id || !targetUserId) {
        return { success: false, message: 'Document ID and targetUserId are required' };
      }
      try {
        const result = await this.apiGateway.api.documents.removeCollaborator(id, targetUserId);
        return { success: true, data: unwrapApiData(result) };
      } catch (error: any) {
        const { message, statusCode } = extractApiError(error, 'Failed to remove collaborator');
        return { success: false, message, ...(statusCode !== undefined ? { statusCode } : {}) };
      }
    });
  }
}
