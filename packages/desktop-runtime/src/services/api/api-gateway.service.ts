import { injectable, singleton } from 'tsyringe';
import { OfficeXApiClient } from '@officex/api-client';
import { ILogger } from '../../interfaces/ILogger';

@singleton()
@injectable()
export class ApiGatewayService {
  private client: OfficeXApiClient;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private currentUser: any = null;
  private authEpoch = 0;

  constructor(private readonly logger: ILogger) {
    this.client = new OfficeXApiClient({
      baseURL: process.env.API_BASE_URL || 'https://office-api.downloadtainguyen.com/api/v1',
      getToken: () => this.accessToken,
      getRefreshToken: () => this.refreshToken,
      onTokenRefreshed: (newAccess, newRefresh) => {
        // Ignore stale refresh responses arriving after logout/token reset
        if (!this.accessToken || !this.refreshToken) {
          this.logger.warn('Ignored stale token refresh after session cleared');
          return;
        }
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

  public setTokens(accessToken: string, refreshToken: string, user?: any) {
    this.authEpoch += 1;
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    if (user !== undefined) this.currentUser = user;
  }

  public setTokensIfEpoch(
    accessToken: string,
    refreshToken: string,
    expectedEpoch: number,
    user?: any
  ): boolean {
    if (expectedEpoch !== this.authEpoch) {
      return false;
    }
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    if (user !== undefined) this.currentUser = user;
    return true;
  }

  public getCurrentUser(): any {
    return this.currentUser;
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
    this.currentUser = null;
  }
}
