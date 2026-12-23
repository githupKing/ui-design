export interface ShareCredential { shareId: string; token: string }
interface CommonBridge {
  container: HTMLElement; apiBase: string;
  navigate(path: string): Promise<void>;
  registerLeaveGuard(guard: () => Promise<boolean>): () => void;
  notify(message: string, level: 'info' | 'error'): void;
}
export interface EditorBridge extends CommonBridge {
  basename: '/editor'; mode: 'edit'; getAccessToken(): string | null; getUserId?():string|null;
}
export interface ViewerBridge extends CommonBridge {
  basename: '/view'; mode: 'view'; getShareCredential(): ShareCredential | null;
}
export type MicroBridge = EditorBridge | ViewerBridge;
