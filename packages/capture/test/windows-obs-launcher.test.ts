import { describe, expect, it, vi } from 'vitest'
import {
  WindowsObsLauncher,
  enableOwnedObsWebsocketServer,
  markOwnedObsFirstRunDone,
  type WindowsProcessContainer,
} from '../src/windows-obs-launcher.js'

function child(pid = 4242) {
  return {
    pid,
    kill: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
  }
}

describe('enableOwnedObsWebsocketServer', () => {
  it('writes only below the explicitly owned portable config root', () => {
    const writes: Array<{ path: string; content: string }> = []
    const deps = {
      mkdir: vi.fn(),
      read: vi.fn(() => '{"auth_required":true}'),
      write: vi.fn((path: string, content: string) => writes.push({ path, content })),
    }

    enableOwnedObsWebsocketServer('C:\\AxiStream\\obs-runtime\\32.1.2\\config', deps)

    expect(deps.mkdir).toHaveBeenCalledWith(
      'C:\\AxiStream\\obs-runtime\\32.1.2\\config\\obs-studio\\plugin_config\\obs-websocket',
    )
    expect(writes[0].path).toContain('C:\\AxiStream\\obs-runtime\\32.1.2\\config\\obs-studio')
    expect(JSON.parse(writes[0].content)).toEqual({ auth_required: true, server_enabled: true })
  })
})

function iniDeps(initial: string | null) {
  const writes: Array<{ path: string; content: string }> = []
  return {
    writes,
    deps: {
      mkdir: vi.fn(),
      read: vi.fn(() => initial),
      write: vi.fn((path: string, content: string) => writes.push({ path, content })),
    },
  }
}

describe('markOwnedObsFirstRunDone', () => {
  const root = '/home/u/.var/app/link.axi.AxiStream.OBS/config'
  const join = (...p: string[]) => p.join('/')

  it('creates user.ini with FirstRun=true when OBS has never run', () => {
    const { writes, deps } = iniDeps(null)
    markOwnedObsFirstRunDone(root, deps, join)
    expect(deps.mkdir).toHaveBeenCalledWith(`${root}/obs-studio`)
    expect(writes).toEqual([{ path: `${root}/obs-studio/user.ini`, content: '[General]\nFirstRun=true\n' }])
  })

  it('adds FirstRun to an existing [General] section without touching other keys', () => {
    const { writes, deps } = iniDeps('[General]\nPre31Migrated=true\n\n[BasicWindow]\ngeometry=abc\n')
    markOwnedObsFirstRunDone(root, deps, join)
    expect(writes[0].content).toBe('[General]\nFirstRun=true\nPre31Migrated=true\n\n[BasicWindow]\ngeometry=abc\n')
  })

  it('flips FirstRun=false to true', () => {
    const { writes, deps } = iniDeps('[General]\nFirstRun=false\n')
    markOwnedObsFirstRunDone(root, deps, join)
    expect(writes[0].content).toBe('[General]\nFirstRun=true\n')
  })

  it('prepends a [General] section when the file has none', () => {
    const { writes, deps } = iniDeps('[BasicWindow]\ngeometry=abc\n')
    markOwnedObsFirstRunDone(root, deps, join)
    expect(writes[0].content).toBe('[General]\nFirstRun=true\n\n[BasicWindow]\ngeometry=abc\n')
  })

  it('does not rewrite the file when FirstRun is already true', () => {
    const { writes, deps } = iniDeps('[General]\nFirstRun=true\n')
    markOwnedObsFirstRunDone(root, deps, join)
    expect(writes).toEqual([])
  })

  it('ignores a FirstRun key that lives in another section', () => {
    const { writes, deps } = iniDeps('[General]\nX=1\n[Other]\nFirstRun=true\n')
    markOwnedObsFirstRunDone(root, deps, join)
    expect(writes[0].content).toBe('[General]\nFirstRun=true\nX=1\n[Other]\nFirstRun=true\n')
  })
})

describe('WindowsObsLauncher', () => {
  it('launches the explicit private executable with portable OBS 32 flags', () => {
    const proc = child()
    const container: WindowsProcessContainer = { assign: vi.fn(), close: vi.fn() }
    const spawn = vi.fn(() => proc as never)
    const launcher = new WindowsObsLauncher({
      executablePath: 'C:\\AxiStream\\obs-runtime\\32.1.2\\bin\\64bit\\obs64.exe',
      configRoot: 'C:\\AxiStream\\obs-runtime\\32.1.2\\config',
      spawn,
      createContainer: () => container,
      configureOwnedObs: vi.fn(),
    })

    launcher.launch(['--collection', 'AxiStream'])

    expect(spawn).toHaveBeenCalledOnce()
    const [exe, args, opts] = spawn.mock.calls[0] as unknown as [string, string[], { cwd: string }]
    expect(exe).toBe('C:\\AxiStream\\obs-runtime\\32.1.2\\bin\\64bit\\obs64.exe')
    expect(args).toEqual(expect.arrayContaining([
      '--portable', '--disable-updater', '--disable-missing-files-check', '--multi',
      '--collection', 'AxiStream',
    ]))
    expect(args).not.toContain('--disable-shutdown-check')
    expect(opts.cwd).toBe('C:\\AxiStream\\obs-runtime\\32.1.2\\bin\\64bit')
    expect(container.assign).toHaveBeenCalledWith(4242)
  })

  it('kills only the newly spawned child when containment fails', () => {
    const proc = child()
    const container: WindowsProcessContainer = {
      assign: vi.fn(() => { throw new Error('AssignProcessToJobObject failed') }),
      close: vi.fn(),
    }
    const launcher = new WindowsObsLauncher({
      executablePath: 'C:\\AxiStream\\owned\\obs64.exe',
      configRoot: 'C:\\AxiStream\\owned\\config',
      spawn: vi.fn(() => proc as never),
      createContainer: () => container,
      configureOwnedObs: vi.fn(),
    })

    expect(() => launcher.launch([])).toThrow('Could not contain AxiStream OBS')
    expect(proc.kill).toHaveBeenCalledOnce()
    expect(container.close).toHaveBeenCalledOnce()
  })

  it('stops only its tracked job and never performs an image-wide kill', async () => {
    const proc = child()
    const container: WindowsProcessContainer = { assign: vi.fn(), close: vi.fn() }
    const spawn = vi.fn(() => proc as never)
    const launcher = new WindowsObsLauncher({
      executablePath: 'C:\\AxiStream\\owned\\obs64.exe',
      configRoot: 'C:\\AxiStream\\owned\\config',
      spawn,
      createContainer: () => container,
      configureOwnedObs: vi.fn(),
    })
    launcher.launch([])

    await launcher.stopOwned()

    expect(container.close).toHaveBeenCalledOnce()
    expect(proc.kill).toHaveBeenCalledOnce()
    expect(spawn).toHaveBeenCalledOnce()
  })
})
