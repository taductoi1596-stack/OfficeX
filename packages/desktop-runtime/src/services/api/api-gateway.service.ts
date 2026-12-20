import { injectable, singleton } from 'tsyringe';
import { OfficeXApiClient } from '@officex/api-client';
import { ILogger } from '../../interfaces/ILogger';

@singleton()
@injectable()
export class ApiGatewayService {
  private client: OfficeXApiClient;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;

  constructor(private readonly logger: ILogger) {
    this.client = new OfficeXApiClient({
      baseURL: process.env.API_BASE_URL || 'https://office-api.downloadtainguyen.com/api/v1',
      getToken: () => this.accessToken,
      getRefreshToken: () => this.refreshToken,
      onTokenRefreshed: (newAccess, newRefresh) => {
        this.accessToken = newAccess;
        this.refreshToken = newRefresh;
        this.logger.info('Tokens refreshed successfully');
      },
      onUnauthorized: () => {
        this.clearTokens();
        this.logger.warn('User is unauthorized. Need to login again.');
      },
    });
  }

  public get api(): OfficeXApiClient {
    return this.client;
  }

  public setTokens(accessToken: string, refreshToken: string) {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }

  public getAccessToken(): string | null {
    return this.accessToken;
  }

  public getRefreshToken(): string | null {
    return this.refreshToken;
  }

  public hasSession(): boolean {
    return Boolean(this.accessToken && this.refreshToken);
  }

  public clearTokens() {
    this.accessToken = null;
    this.refreshToken = null;
  }
}
