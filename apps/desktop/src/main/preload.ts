import { contextBridge, ipcRenderer, webUtils } from 'electron';

const ALLOWED_INVOKE_CHANNELS = new Set([
  'api:auth:login',
  'api:auth:status',
  'api:auth:logout',
  'api:documents:list',
  'api:documents:create',
  'api:documents:get',
  'api:documents:update',
  'api:documents:delete',
  'api:documents:collaborators',
  'api:documents:share',
  'api:documents:removeCollaborator',
  'preferences:get',
  'preferences:set',
  'auth:encryptSecret',
  'auth:decryptSecret',
  'app:getDesktopPath',
  'app:getUserFolders',
  'app-manager:install',
  'app-manager:uninstall',
  'app-manager:reinstall',
  'app-manager:getStatus',
  'app-manager:openControlPanel',
  'app-manager:downloadInstaller',
  'ai:getConfig',
  'ai:saveConfig',
  'ai:testExternal',
  'ai:testModel',
  'ai:chat',
  'ai:streamStart',
  'ai:streamCancel',
  'check-update',
  'update:getStatus',
  'update:setFeedUrl',
  'updater:ready',
  'quit-and-install',
  'copy-clipboard',
  'read-clipboard-image',
  'clipboard:read-all',
  'dialog:getPrinters',
  'dialog:print',
  'dialog:showOpenDialog',
  'dialog:showSaveDialog',
  'fs:exists',
  'fs:readFile',
  'fs:writeFile',
  'get-recovery-items',
  'resolve-recovery',
  'simulate-crash',
  'launch-app',
  'open-settings',
  'request-shutdown',
  'show-dialog',
  'show-notification',
  'shell:openExternal',
  'shell:showItemInFolder',
  'pdf:exportHtml',
  'pdf:extractText',
  'recent-documents:list',
  'recent-documents:add',
  'recent-documents:remove',
  'recent-documents:clear',
  'license:getStatus',
  'license:getPlans',
  'license:register',
  'license:login',
  'license:loginWithGoogle',
  'license:requestPasswordReset',
  'license:resetPassword',
  'license:updateProfile',
  'license:changePassword',
  'license:upgrade',
  'license:createPaymentRequest',
  'license:confirmPaymentSent',
  'license:logout',
  'license:checkAndEnforce',
  'license:canInstall',
  'license:resetInstallBlock',
  'license:admin:getUsers',
  'license:admin:approveUser',
  'license:admin:rejectUser',
  'license:admin:blockUser',
  'license:admin:deleteUser',
  'license:admin:extendUser',
  'license:admin:getPaymentRequests',
  'license:admin:approvePaymentRequest',
  'license:admin:rejectPaymentRequest',
  'window-close',
  'window-minimize',
  'window-maximize',
]);

// Channels handled exclusively via ipcMain.handle (excluded from legacy ipc-invoke / invokeRaw).
const IPC_HANDLE_ONLY_CHANNELS = new Set([
  'ipc-invoke',
  'api:auth:login',
  'api:auth:status',
  'api:auth:logout',
  'api:documents:list',
  'api:documents:create',
  'api:documents:get',
  'api:documents:update',
  'api:documents:delete',
  'api:documents:collaborators',
  'api:documents:share',
  'api:documents:removeCollaborator',
  'ai:streamStart',
  'fs:exists',
  'preferences:get',
  'preferences:set',
  'license:updateProfile',
  'license:changePassword',
]);

const ALLOWED_INVOKE_RAW_CHANNELS = new Set(
  Array.from(ALLOWED_INVOKE_CHANNELS).filter((ch) => !IPC_HANDLE_ONLY_CHANNELS.has(ch))
);

function safeInvoke(channel: string, ...args: any[]) {
  if (!ALLOWED_INVOKE_CHANNELS.has(channel)) {
    return Promise.reject(new Error(`Blocked IPC channel: ${channel}`));
  }
  return ipcRenderer.invoke(channel, ...args);
}

contextBridge.exposeInMainWorld('ipc', {
  invoke: safeInvoke,
  on: (channel: string, callback: (...args: any[]) => void) => {
    const subscription = (_event: any, ...args: any[]) => callback(...args);
    ipcRenderer.on(channel, subscription);
    return () => ipcRenderer.removeListener(channel, subscription);
  }
});

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: safeInvoke,
  invokeRaw: (request: any) => {
    const channel = request?.channel;
    if (typeof channel !== 'string' || !ALLOWED_INVOKE_RAW_CHANNELS.has(channel)) {
      return Promise.reject(new Error(`Blocked IPC channel: ${String(channel)}`));
    }
    return ipcRenderer.invoke('ipc-invoke', request);
  },
  getPathForFile: (file: File) => {
    try {
      return typeof webUtils?.getPathForFile === 'function' ? webUtils.getPathForFile(file) : '';
    } catch {
      return '';
    }
  },
  openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  onRequestClose: (callback: () => void) => {
    const sub = () => callback();
    ipcRenderer.on('window:request-close', sub);
    return () => ipcRenderer.removeListener('window:request-close', sub);
  },
  
  api: {
    auth: {
      login: (email: string, password: string) => ipcRenderer.invoke('api:auth:login', { email, password }),
      status: () => ipcRenderer.invoke('api:auth:status'),
      logout: () => ipcRenderer.invoke('api:auth:logout'),
    },
    documents: {
      list: () => ipcRenderer.invoke('api:documents:list'),
      create: (data: any) => ipcRenderer.invoke('api:documents:create', data),
      get: (id: string) => ipcRenderer.invoke('api:documents:get', id),
      update: (id: string, data: any) => ipcRenderer.invoke('api:documents:update', { id, ...data }),
      delete: (id: string) => ipcRenderer.invoke('api:documents:delete', id),
      collaborators: (id: string) => ipcRenderer.invoke('api:documents:collaborators', id),
      share: (id: string, email: string, role: 'VIEWER' | 'EDITOR' = 'VIEWER') =>
        ipcRenderer.invoke('api:documents:share', { id, email, role }),
      removeCollaborator: (id: string, targetUserId: string) =>
        ipcRenderer.invoke('api:documents:removeCollaborator', { id, targetUserId }),
    }
  },

  // Cross-app Shared Preferences
  preferences: {
    get: () => ipcRenderer.invoke('preferences:get'),
    set: (patch: any) => ipcRenderer.invoke('preferences:set', patch),
    onChange: (callback: (prefs: any) => void) => {
      const sub = (_event: any, data: any) => callback(data);
      ipcRenderer.on('preferences:changed', sub);
      return () => ipcRenderer.removeListener('preferences:changed', sub);
    },
  },
  
  // Window Management
  closeWindow: () => ipcRenderer.invoke('window-close'),
  minimizeWindow: () => ipcRenderer.invoke('window-minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window-maximize'),
  
  // App Management
  launchApp: (appId: string) => ipcRenderer.invoke('launch-app', appId),
  openSettings: () => ipcRenderer.invoke('open-settings'),

  // Updates
  checkForUpdates: () => ipcRenderer.invoke('check-update'),
  getUpdateStatus: () => ipcRenderer.invoke('update:getStatus'),
  setUpdateFeedUrl: (url: string) => ipcRenderer.invoke('update:setFeedUrl', url),
  quitAndInstall: () => ipcRenderer.invoke('quit-and-install'),
  onUpdateProgress: (callback: (progress: any) => void) => {
    const sub = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update-progress', sub);
    return () => ipcRenderer.removeListener('update-progress', sub);
  },
  onUpdateAvailable: (callback: (info: any) => void) => {
    const sub = (_event: any, data: any) => callback(data);
    ipcRenderer.on('update-available', sub);
    return () => ipcRenderer.removeListener('update-available', sub);
  },
  onRequireAuth: (callback: () => void) => {
    const sub = () => callback();
    ipcRenderer.on('launcher:require-auth', sub);
    return () => ipcRenderer.removeListener('launcher:require-auth', sub);
  },
  onRequirePurchase: (callback: () => void) => {
    const sub = () => callback();
    ipcRenderer.on('launcher:require-purchase', sub);
    return () => ipcRenderer.removeListener('launcher:require-purchase', sub);
  },

  // Recovery
  getRecoveryItems: () => ipcRenderer.invoke('get-recovery-items'),
  resolveRecovery: (action: string) => ipcRenderer.invoke('resolve-recovery', action),
  simulateCrash: () => ipcRenderer.invoke('simulate-crash'),

  // Platform Services
  showDialog: (title: string, message: string) => ipcRenderer.invoke('show-dialog', { title, message }),
  copyToClipboard: (text: string) => ipcRenderer.invoke('copy-clipboard', text),
  readClipboardImage: () => ipcRenderer.invoke('read-clipboard-image'),
  readClipboardAll: () => ipcRenderer.invoke('clipboard:read-all'),
  showNotification: (title: string, body: string) => ipcRenderer.invoke('show-notification', { title, body }),

  // Startup status (Progressive Startup — Deferred phase)
  onStartupStatus: (callback: (event: any) => void) => {
    const sub = (_event: any, data: any) => callback(data);
    ipcRenderer.on('startup-status', sub);
    return () => ipcRenderer.removeListener('startup-status', sub);
  },

  // Shutdown
  requestShutdown: () => ipcRenderer.invoke('request-shutdown'),
  onShutdownInitiated: (callback: () => void) => {
    const sub = () => callback();
    ipcRenderer.on('shutdown-initiated', sub);
    return () => ipcRenderer.removeListener('shutdown-initiated', sub);
  },

  // App Installer & Windows Control Panel Integration
  appManager: {
    install: (appId: string) => ipcRenderer.invoke('app-manager:install', appId),
    uninstall: (appId: string) => ipcRenderer.invoke('app-manager:uninstall', appId),
    reinstall: (appId: string) => ipcRenderer.invoke('app-manager:reinstall', appId),
    getStatus: () => ipcRenderer.invoke('app-manager:getStatus'),
    openControlPanel: () => ipcRenderer.invoke('app-manager:openControlPanel'),
    downloadInstaller: (appId: string) => ipcRenderer.invoke('app-manager:downloadInstaller', appId),
  },

  // Recent Documents
  recentDocuments: {
    list: () => ipcRenderer.invoke('recent-documents:list'),
    add: (filePath: string, app?: string) => ipcRenderer.invoke('recent-documents:add', { filePath, app }),
    remove: (filePath: string) => ipcRenderer.invoke('recent-documents:remove', { filePath }),
    clear: () => ipcRenderer.invoke('recent-documents:clear'),
    onChanged: (callback: () => void) => {
      const sub = () => callback();
      ipcRenderer.on('recent-documents:changed', sub);
      return () => ipcRenderer.removeListener('recent-documents:changed', sub);
    },
  },

  // License, User Auth & Subscription
  license: {
    getStatus: () => ipcRenderer.invoke('license:getStatus'),
    getPlans: () => ipcRenderer.invoke('license:getPlans'),
    register: (data: any) => ipcRenderer.invoke('license:register', data),
    login: (data: any) => ipcRenderer.invoke('license:login', data),
    loginWithGoogle: () => ipcRenderer.invoke('license:loginWithGoogle'),
    requestPasswordReset: (email: string) => ipcRenderer.invoke('license:requestPasswordReset', { email }),
    resetPassword: (data: { email: string; code: string; newPassword: string }) => ipcRenderer.invoke('license:resetPassword', data),
    updateProfile: (displayName: string) => ipcRenderer.invoke('license:updateProfile', { displayName }),
    changePassword: (currentPassword: string, newPassword: string) =>
      ipcRenderer.invoke('license:changePassword', { currentPassword, newPassword }),
    upgrade: (planId: string) => ipcRenderer.invoke('license:upgrade', planId),
    createPaymentRequest: (planId: string) => ipcRenderer.invoke('license:createPaymentRequest', { planId }),
    confirmPaymentSent: (requestId: string) => ipcRenderer.invoke('license:confirmPaymentSent', { requestId }),
    logout: () => ipcRenderer.invoke('license:logout'),
    checkAndEnforce: () => ipcRenderer.invoke('license:checkAndEnforce'),
    canInstall: () => ipcRenderer.invoke('license:canInstall'),
    resetInstallBlock: (userId?: string) => ipcRenderer.invoke('license:resetInstallBlock', userId ? { userId } : undefined),
    onChanged: (callback: () => void) => {
      const sub = () => callback();
      ipcRenderer.on('license:changed', sub);
      return () => ipcRenderer.removeListener('license:changed', sub);
    },
    admin: {
      getUsers: () => ipcRenderer.invoke('license:admin:getUsers'),
      approveUser: (userId: string, planId?: string) => ipcRenderer.invoke('license:admin:approveUser', { userId, planId }),
      rejectUser: (userId: string) => ipcRenderer.invoke('license:admin:rejectUser', { userId }),
      blockUser: (userId: string) => ipcRenderer.invoke('license:admin:blockUser', { userId }),
      deleteUser: (userId: string) => ipcRenderer.invoke('license:admin:deleteUser', { userId }),
      extendUser: (userId: string, days: number) => ipcRenderer.invoke('license:admin:extendUser', { userId, days }),
      getPaymentRequests: () => ipcRenderer.invoke('license:admin:getPaymentRequests'),
      approvePaymentRequest: (requestId: string) => ipcRenderer.invoke('license:admin:approvePaymentRequest', { requestId }),
      rejectPaymentRequest: (requestId: string) => ipcRenderer.invoke('license:admin:rejectPaymentRequest', { requestId }),
    }
  },

  // Central AI Config & External Ollama Proxy
  ai: {
    getConfig: () => ipcRenderer.invoke('ai:getConfig'),
    saveConfig: (config: any) => ipcRenderer.invoke('ai:saveConfig', config),
    testExternal: (payload?: { url?: string; token?: string }) => ipcRenderer.invoke('ai:testExternal', payload),
    testModel: (payload?: { url?: string; token?: string; model?: string }) => ipcRenderer.invoke('ai:testModel', payload),
    chat: (payload: { appId: string; messages: any[]; model?: string; temperature?: number; maxTokens?: number }) =>
      ipcRenderer.invoke('ai:chat', payload),
    streamStart: (payload: { requestId: string; appId: string; messages: any[]; model?: string; temperature?: number; maxTokens?: number }) =>
      ipcRenderer.invoke('ai:streamStart', payload),
    streamCancel: (requestId: string) => ipcRenderer.invoke('ai:streamCancel', { requestId }),
    onStreamData: (callback: (data: any) => void) => {
      const sub = (_event: any, data: any) => callback(data);
      ipcRenderer.on('ai:streamData', sub);
      return () => ipcRenderer.removeListener('ai:streamData', sub);
    },
    onConfigChanged: (callback: () => void) => {
      const sub = () => callback();
      ipcRenderer.on('ai:configChanged', sub);
      return () => ipcRenderer.removeListener('ai:configChanged', sub);
    },
  }
});
