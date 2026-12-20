/// <reference types="vite/client" />

interface TalosNativeBridgeInterface {
  signInWithGoogle: (clientId: string) => void;
  signOutGoogle: () => void;
  getPendingIntentFile: () => string;
  printHtml?: (title: string, html: string) => void;
}

declare global {
  interface Window {
    TalosNative?: TalosNativeBridgeInterface;
    __onTalosGoogleSignIn?: (payload: string) => void;
    __onTalosOpenFileIntent?: (payload: string) => void;
  }
}

export {};
