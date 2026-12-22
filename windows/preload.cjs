'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// The dashboard already speaks the small WKWebView bridge used by macOS.
// Keep that surface narrow and forward validated requests to the main process.
contextBridge.exposeInMainWorld('webkit', {
  messageHandlers: {
    deck: {
      postMessage(message) {
        if (!message || typeof message !== 'object' || Array.isArray(message)) return
        const { area } = message
        ipcRenderer.send('deck-message', {
          provider: typeof message.provider === 'string' ? message.provider : undefined,
          action: typeof message.action === 'string' ? message.action : undefined,
          url: typeof message.url === 'string' ? message.url : undefined,
          compact: typeof message.compact === 'boolean' ? message.compact : undefined,
          area: Array.isArray(area) && area.length === 4 && area.every(Number.isFinite) ? [...area] : undefined,
          window: typeof message.window === 'string' ? message.window : undefined,
        })
      },
    },
  },
})
