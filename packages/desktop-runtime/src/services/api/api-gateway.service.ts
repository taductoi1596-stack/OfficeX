import { injectable, singleton } from 'tsyringe';
import { OfficeXApiClient } from '@officex/api-client';
import { ILogger } from '../../interfaces/ILogger';

@singleton()
@injectable()
export class ApiGatewayService {
  private client: OfficeXApiClient;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private authEpoch = 0;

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

  public getAuthEpoch(): number {
    return this.authEpoch;
  }

  public bumpAuthEpoch(): number {
    this.authEpoch += 1;
    return this.authEpoch;
  }

  public setTokens(accessToken: string, refreshToken: string) {
    this.authEpoch += 1;
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }

  public setTokensIfEpoch(accessToken: string, refreshToken: string, expectedEpoch: number): boolean {
    if (expectedEpoch !== this.authEpoch) {
      return false;
    }
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    return true;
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
    this.authEpoch += 1;
    this.accessToken = null;
    this.refreshToken = null;
  }
}
