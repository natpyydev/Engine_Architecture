import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative base: every built JS/CSS/Three.js asset resolves under
  // https://natpyydev.github.io/Engine_Architecture/ (and under any other sub-path).
  // The native builds (Capacitor WebView / Tauri) also need './', so NATIVE_BUILD is set
  // explicitly to make that requirement visible; the GitHub Pages build is unchanged.
  base: process.env.NATIVE_BUILD === 'true' ? './' : './',
  plugins: [react()],
  // The AI tutor runs in an ES-module Web Worker (it uses dynamic imports)
  worker: { format: 'es' },
  // Keep transformers.js / ONNX Runtime out of Vite's dependency pre-bundling: pre-bundling rewrites the
  // module URLs that ONNX Runtime uses to find and dynamically import its ort-wasm-*.mjs / .wasm files.
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
  server: {
    port: 5173,
    host: true
  },
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          vendor: ['react', 'react-dom', 'lucide-react']
        }
      }
    }
  }
})
