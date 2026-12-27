import { execFile } from 'node:child_process'
import { defineConfig, normalizePath } from 'vite'
import { selectDevice } from './tools/device.mjs'
import { relative, resolve } from 'node:path'

const target = selectDevice()
export default defineConfig({
  server: { host: '0.0.0.0', port: 4182, strictPort: true },
  preview: { host: '0.0.0.0', port: 4183, strictPort: true },
  publicDir: target.publicDir,
  build: { outDir: target.outDir },
  resolve: { alias: { '@device': resolve(target.entry) } },
  plugins: [
    {
      name: 'assembly-watch',
      configureServer(server) {
        if (!target.prepare) return
        let timer,
          running = false,
          pending = false
        function rebuild() {
          if (running) {
            pending = true
            return
          }
          running = true
          execFile(
            process.execPath,
            ['tools/assets.mjs'],
            {
              cwd: server.config.root,
              env: { ...process.env, YINENG_DEVICE: target.id },
            },
            (error, stdout) => {
              running = false
              if (error) server.config.logger.error(error.message)
              else {
                server.config.logger.info(stdout)
                server.ws.send({ type: 'full-reload', path: '*' })
              }
              if (pending) {
                pending = false
                rebuild()
              }
            },
          )
        }
        server.watcher.on('all', (event, file) => {
          if (!target.inputs.test(normalizePath(relative(server.config.root, file)))) return
          clearTimeout(timer)
          timer = setTimeout(rebuild, 300)
        })
        server.httpServer?.once('close', () => clearTimeout(timer))
      },
    },
  ],
})
