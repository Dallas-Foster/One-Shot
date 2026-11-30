// The parts of the CrazyGames HTML5 SDK v3 this game uses (https://docs.crazygames.com/sdk/intro/).
// The SDK is a <script> the crazygames Vite mode adds to index.html, not an npm package, so its
// types are written here. Async methods reject with { code, message }.

export type CgEnvironment = 'local' | 'crazygames' | 'disabled';

export type CgError = { code: string; message?: string };

export type CgAdCallbacks = {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: CgError) => void;
};

export type CgUser = { username: string; profilePictureUrl?: string };

export type CgSdk = {
  init(): Promise<void>;
  readonly environment: CgEnvironment;
  ad: {
    requestAd(kind: 'midgame' | 'rewarded', callbacks: CgAdCallbacks): void;
  };
  banner: {
    requestBanner(o: { id: string; width: number; height: number }): Promise<void>;
    clearBanner(id: string): void;
  };
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
  };
  user: {
    readonly isUserAccountAvailable: boolean;
    getUser(): Promise<CgUser | null>;
    showAuthPrompt(): Promise<CgUser>;
    /** No signing key = IN_GAME_AUTH_LEGACY, which the server verifies (publicKey.json). */
    getUserToken(): Promise<string>;
  };
};

export type CgWindow = { CrazyGames?: { SDK?: CgSdk } };

export function isCgError(err: unknown): err is CgError {
  return typeof err === 'object' && err !== null && typeof (err as CgError).code === 'string';
}
