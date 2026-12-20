import { AxiosInstance } from 'axios';

export class DocumentsApi {
  constructor(private client: AxiosInstance) {}

  async create(data: any) {
    return this.client.post('/documents', data);
  }

  async findAll() {
    return this.client.get('/documents');
  }

  async findOne(id: string) {
    return this.client.get(`/documents/${id}`);
  }

  async update(id: string, data: any) {
    return this.client.patch(`/documents/${id}`, data);
  }

  async delete(id: string) {
    return this.client.delete(`/documents/${id}`);
  }

  async getCollaborators(id: string) {
    return this.client.get(`/documents/${encodeURIComponent(id)}/collaborators`);
  }

  async share(id: string, payload: { email: string; role: 'VIEWER' | 'EDITOR' }) {
    return this.client.post(`/documents/${encodeURIComponent(id)}/share`, payload);
  }

  async removeCollaborator(id: string, targetUserId: string) {
    return this.client.delete(
      `/documents/${encodeURIComponent(id)}/collaborators/${encodeURIComponent(targetUserId)}`
    );
  }
}
