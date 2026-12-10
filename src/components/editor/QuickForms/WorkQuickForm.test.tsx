import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { inspectFile, type UploadOptions, type UploadResult } from '@/lib/upload'

import {
  fakeContentApi,
  imageFile,
  media,
  renderContentEditor,
  type FakeApi,
} from '../lib/content-test-render'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { MISSING_PHOTO, MISSING_TITLE, WAIT_UPLOADS, type SubmitOutcome } from './drafts'
import { WorkQuickForm, workAdminHref } from './WorkQuickForm'

const MB = 1024 * 1024

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** Subidas que el test termina a mano (`finish(i)`), con su progreso. */
function manualUploads(api: FakeApi) {
  const calls: Array<{
    file: File
    opts: UploadOptions
    resolve: (r: UploadResult) => void
  }> = []
  api.upload.mockImplementation(
    (file, opts) => new Promise<UploadResult>((resolve) => calls.push({ file, opts, resolve })),
  )
  return {
    calls,
    async finish(i: number, result: UploadResult = { ok: true, media: media(200 + i) }) {
      await act(async () => calls[i]!.resolve(result))
    },
  }
}

function renderForm(
  api: FakeApi = fakeContentApi(),
  onSubmit = vi
    .fn<(d: unknown) => Promise<SubmitOutcome>>()
    .mockResolvedValue({ ok: true, id: 90 }),
) {
  const onCancel = vi.fn()
  render(<WorkQuickForm api={api} uploadMode="server" onSubmit={onSubmit} onCancel={onCancel} />)
  return { api, onSubmit, onCancel }
}

const create = () => screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement
const blockers = () => document.querySelector('[data-blockers]')?.textContent ?? ''
const fileInput = () =>
  document.querySelector<HTMLInputElement>('[data-photo-field] input[type=file]')!
async function choose(...files: File[]) {
  await act(async () => {
    fireEvent.change(fileInput(), { target: { files } })
  })
}
const typeTitle = (value: string) =>
  fireEvent.change(screen.getByLabelText(/^Título/), { target: { value } })

describe('WorkQuickForm (F-01)', () => {
  it('AC-flow-28 A-25: Crear is disabled without a title, without an uploaded photo or while uploads run, with the reason visible', async () => {
    const api = fakeContentApi()
    const up = manualUploads(api)
    renderForm(api)
    expect(document.activeElement).toBe(screen.getByLabelText(/^Título/))
    expect(create().disabled).toBe(true)
    expect(blockers()).toContain(MISSING_TITLE)
    expect(blockers()).toContain(MISSING_PHOTO)
    typeTitle('Mar')
    expect(blockers()).not.toContain(MISSING_TITLE)
    await choose(imageFile('mar.jpg'))
    await waitFor(() => expect(up.calls).toHaveLength(1))
    expect(create().disabled).toBe(true)
    expect(blockers()).toContain(WAIT_UPLOADS)
    await up.finish(0)
    expect(create().disabled).toBe(false)
    expect(document.querySelector('[data-blockers]')).toBeNull()
  })

  it('AC-flow-23: at most 2 uploads at a time, one accessible bar per file, a failure does not stop the others and can be retried', async () => {
    const api = fakeContentApi()
    const up = manualUploads(api)
    renderForm(api)
    await choose(imageFile('a.jpg', 1000), imageFile('b.jpg', 1000), imageFile('c.jpg', 1000))
    await waitFor(() => expect(up.calls).toHaveLength(2))
    expect(up.calls.map((c) => c.file.name)).toEqual(['a.jpg', 'b.jpg'])
    // progreso: "Subiendo «a.jpg», 40 %"; "Procesando «b.jpg»"
    act(() => up.calls[0]!.opts.onProgress?.({ phase: 'uploading', loaded: 400, total: 1000 }))
    act(() => up.calls[1]!.opts.onProgress?.({ phase: 'processing', loaded: 1000, total: 1000 }))
    expect(screen.getByRole('progressbar', { name: 'Subiendo «a.jpg», 40 %' })).toBeTruthy()
    expect(screen.getByRole('progressbar', { name: 'Procesando «b.jpg»' })).toBeTruthy()
    expect(screen.getAllByRole('progressbar')).toHaveLength(3)
    // falla una: la tercera arranca igual
    await up.finish(0, { ok: false, code: 'NETWORK', message: 'No se pudo subir «a.jpg».' })
    await waitFor(() => expect(up.calls).toHaveLength(3))
    expect(document.querySelector('[data-photo="a.jpg"] [role=alert]')?.textContent).toBe(
      'No se pudo subir «a.jpg».',
    )
    await up.finish(1)
    await up.finish(2)
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
    // reintentar la que falló
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(up.calls).toHaveLength(4))
    expect(up.calls[3]!.file.name).toBe('a.jpg')
  })

  it('AC-flow-23: cancelling deletes the uploaded media; with uploads running it asks first and aborts them', async () => {
    const api = fakeContentApi()
    const up = manualUploads(api)
    const { onCancel } = renderForm(api)
    await choose(imageFile('a.jpg'), imageFile('b.jpg'))
    await waitFor(() => expect(up.calls).toHaveLength(2))
    await up.finish(0, { ok: true, media: media(31) })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    // pregunta: hay una subiendo
    expect(screen.getByText('Hay fotos subiendo: si cancelás, se descartan.')).toBeTruthy()
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }))
    expect(screen.getByRole('button', { name: 'Crear' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Descartar y cerrar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(api.deleteMedia).toHaveBeenCalledWith(31)
    expect(up.calls[1]!.opts.signal?.aborted).toBe(true)
  })

  // Revisión de subidas (2026-12-10, I1): el AbortController nacía recién al arrancar la subida, así
  // que cancelar o quitar no frenaba las que esperaban en la cola → se subían igual (media huérfanos).
  it('AC-flow-23: cancelling with a 3rd photo queued never uploads it', async () => {
    const api = fakeContentApi()
    const up = manualUploads(api)
    renderForm(api)
    await choose(imageFile('a.jpg'), imageFile('b.jpg'), imageFile('c.jpg'))
    await waitFor(() => expect(up.calls).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Descartar y cerrar' }))
    expect(up.calls.every((c) => c.opts.signal?.aborted)).toBe(true)
    await up.finish(0, { ok: false, code: 'ABORTED', message: 'cancelada' })
    await up.finish(1, { ok: false, code: 'ABORTED', message: 'cancelada' })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(up.calls).toHaveLength(2)
    expect(up.calls.map((c) => c.file.name)).not.toContain('c.jpg')
    expect(api.deleteMedia).not.toHaveBeenCalled()
  })

  it('AC-flow-23: removing a queued photo never uploads it (the others go on)', async () => {
    const api = fakeContentApi()
    const up = manualUploads(api)
    renderForm(api)
    await choose(imageFile('a.jpg'), imageFile('b.jpg'), imageFile('c.jpg'), imageFile('d.jpg'))
    await waitFor(() => expect(up.calls).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar «c.jpg»' }))
    expect(document.querySelector('[data-photo="c.jpg"]')).toBeNull()
    await up.finish(0)
    await waitFor(() => expect(up.calls).toHaveLength(3))
    expect(up.calls[2]!.file.name).toBe('d.jpg')
    await up.finish(1)
    await up.finish(2)
    expect(up.calls.map((c) => c.file.name)).toEqual(['a.jpg', 'b.jpg', 'd.jpg'])
  })

  it('AC-flow-23: removing a photo while it is still being checked never uploads it', async () => {
    let checked: (r: { ok: true }) => void = () => {}
    const api = fakeContentApi({
      inspect: () => new Promise((r) => (checked = r)),
    })
    renderForm(api)
    await choose(imageFile('a.jpg'))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar «a.jpg»' }))
    await act(async () => checked({ ok: true }))
    expect(api.upload).not.toHaveBeenCalled()
  })

  it('AC-flow-23: aborting during "Procesando…" lets the media be created and then deletes it (cancel and remove)', async () => {
    const api = fakeContentApi()
    const up = manualUploads(api)
    renderForm(api)
    await choose(imageFile('a.jpg'), imageFile('b.jpg'))
    await waitFor(() => expect(up.calls).toHaveLength(2))
    act(() => up.calls[0]!.opts.onProgress?.({ phase: 'processing', loaded: 1, total: 1 }))
    act(() => up.calls[1]!.opts.onProgress?.({ phase: 'processing', loaded: 1, total: 1 }))
    // quitar una mientras se procesa: el servidor la crea igual → se borra al llegar
    fireEvent.click(screen.getByRole('button', { name: 'Quitar «a.jpg»' }))
    await up.finish(0, { ok: true, media: media(77) })
    expect(api.deleteMedia).toHaveBeenCalledWith(77)
    // cancelar el formulario con la otra procesándose: lo mismo
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Descartar y cerrar' }))
    await up.finish(1, { ok: true, media: media(78) })
    expect(api.deleteMedia).toHaveBeenCalledWith(78)
    expect(api.deleteMedia).toHaveBeenCalledTimes(2)
  })

  it('AC-flow-23: removing an uploaded photo deletes its media; ↑/↓ order the gallery (the first is the shelf one)', async () => {
    const onSubmit = vi.fn<(d: unknown) => Promise<SubmitOutcome>>().mockResolvedValue({ ok: true })
    const api = fakeContentApi()
    const up = manualUploads(api)
    renderForm(api, onSubmit)
    typeTitle('Mar')
    await choose(imageFile('a.jpg'), imageFile('b.jpg'), imageFile('c.jpg'))
    await waitFor(() => expect(up.calls).toHaveLength(2))
    await up.finish(0, { ok: true, media: media(1) })
    await up.finish(1, { ok: true, media: media(2) })
    await waitFor(() => expect(up.calls).toHaveLength(3))
    await up.finish(2, { ok: true, media: media(3) })
    fireEvent.click(screen.getByRole('button', { name: 'Quitar «b.jpg»' }))
    expect(api.deleteMedia).toHaveBeenCalledWith(2)
    fireEvent.click(screen.getByRole('button', { name: 'Subir «c.jpg»' }))
    await act(async () => {
      fireEvent.click(create())
    })
    const draft = onSubmit.mock.calls[0]![0] as { photos: Array<{ media?: { id: number } }> }
    expect(draft.photos.map((p) => p.media?.id)).toEqual([3, 1])
  })

  it('AC-flow-21 decision 15: a photo over 25 MB warns without blocking; over 60 MB is rejected without uploading', async () => {
    const api = fakeContentApi({ inspect: inspectFile })
    renderForm(api)
    await choose(imageFile('grande.jpg', 30 * MB))
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1))
    expect(document.querySelector('[data-photo-warning]')?.textContent).toMatch(/25 MB/)
    await choose(imageFile('enorme.jpg', 70 * MB))
    await waitFor(() =>
      expect(document.querySelector('[data-photo="enorme.jpg"] [role=alert]')?.textContent).toMatch(
        /60 MB/,
      ),
    )
    expect(api.upload).toHaveBeenCalledTimes(1)
    // sin "Reintentar": no se puede subir
    expect(
      within(document.querySelector<HTMLElement>('[data-photo="enorme.jpg"]')!).queryByRole(
        'button',
        {
          name: 'Reintentar',
        },
      ),
    ).toBeNull()
  })

  it('AC-flow-28: Crear is disabled while the action runs; an error shows in role="alert" without losing what was typed', async () => {
    let finish: (o: SubmitOutcome) => void = () => {}
    const onSubmit = vi
      .fn<(d: unknown) => Promise<SubmitOutcome>>()
      .mockImplementation(() => new Promise((r) => (finish = r)))
    renderForm(fakeContentApi(), onSubmit)
    typeTitle('Mar')
    await choose(imageFile('mar.jpg'))
    await waitFor(() => expect(create().disabled).toBe(false))
    fireEvent.click(create())
    fireEvent.click(screen.getByRole('button', { name: 'Creando…' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect((screen.getByRole('button', { name: 'Creando…' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
    await act(async () =>
      finish({ ok: false, closed: false, message: 'La sala ya tiene el máximo de estantes.' }),
    )
    expect(document.querySelector('[role=alert] p')?.textContent).toBe(
      'La sala ya tiene el máximo de estantes.',
    )
    expect((screen.getByLabelText(/^Título/) as HTMLInputElement).value).toBe('Mar')
    expect(create().disabled).toBe(false)
  })

  it('AC-flow-28 decision 6: "Crear y abrir ficha completa" opens the admin in a new tab only if it worked', async () => {
    const tab = { opener: {}, location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window)
    const onSubmit = vi
      .fn<(d: unknown) => Promise<SubmitOutcome>>()
      .mockResolvedValueOnce({ ok: false, closed: false, message: 'No.' })
      .mockResolvedValueOnce({ ok: true, id: 90 })
    renderForm(fakeContentApi(), onSubmit)
    typeTitle('Mar')
    await choose(imageFile('mar.jpg'))
    await waitFor(() => expect(create().disabled).toBe(false))
    const full = screen.getByRole('button', { name: 'Crear y abrir ficha completa' })
    await act(async () => {
      fireEvent.click(full)
    })
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.close).toHaveBeenCalledTimes(1)
    expect(tab.location.href).toBe('')
    await act(async () => {
      fireEvent.click(full)
    })
    expect(tab.location.href).toBe(workAdminHref(90))
    expect(tab.opener).toBeNull()
  })

  it('sends the quick fields: year + circa, technique, short description and "Todavía no mostrar"', async () => {
    const api = fakeContentApi()
    const { container } = renderContentEditor({ api })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Agregar…' }))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Obra nueva' }))
    typeTitle('  Mar  ')
    fireEvent.change(screen.getByLabelText('Año'), { target: { value: '1990' } })
    fireEvent.click(screen.getByLabelText('aproximado'))
    fireEvent.change(screen.getByLabelText('Técnica'), { target: { value: 'Óleo' } })
    fireEvent.change(screen.getByLabelText('Descripción corta'), { target: { value: 'Azul.' } })
    fireEvent.click(screen.getByLabelText('Todavía no mostrar (borrador)'))
    await choose(imageFile('mar.jpg'))
    await waitFor(() => expect(create().disabled).toBe(false))
    await act(async () => {
      fireEvent.click(create())
    })
    expect(api.createWorkAt.mock.calls[0]![0].work).toEqual({
      title: 'Mar',
      images: [expect.any(Number)],
      date: { year: 1990, circa: true },
      technique: 'Óleo',
      shortDescription: 'Azul.',
      draft: true,
    })
    // éxito: el estante nuevo elegido y el mensaje de la decisión 13
    expect(document.querySelector('[data-work-quick-form]')).toBeNull()
    expect(container.querySelector('[data-edit-shelf="9"]')?.getAttribute('aria-current')).toBe(
      'true',
    )
    expect(
      screen.getByText('Creaste «Mar». Para sacarla de la sala, quitá su estante.'),
    ).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Deshacer' }) as HTMLButtonElement).disabled).toBe(
      true,
    )
  })

  it("A-44' conflict: the form closes, the room reloads and reopening keeps what was typed and the photos", async () => {
    const api = fakeContentApi({
      createWorkAt: async () => ({
        ok: false,
        code: 'CONFLICT',
        message: 'La sala cambió.',
        details: { currentVersion: 5 },
      }),
    })
    renderContentEditor({ api })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Obra nueva' }))
    typeTitle('Mar')
    await choose(imageFile('mar.jpg'))
    await waitFor(() => expect(create().disabled).toBe(false))
    await act(async () => {
      fireEvent.click(create())
    })
    expect(document.querySelector('[data-work-quick-form]')).toBeNull()
    expect(api.loadRoomEditState).toHaveBeenCalledWith({ areaId: 1 })
    expect(screen.getByRole('alert').textContent).toContain(
      'Revisá si «Mar» ya está y, si no, probá de nuevo.',
    )
    // las fotos subidas no se borran
    expect(api.deleteMedia).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Obra nueva' }))
    expect((screen.getByLabelText(/^Título/) as HTMLInputElement).value).toBe('Mar')
    expect(document.querySelector('[data-photo="mar.jpg"]')?.getAttribute('data-status')).toBe(
      'done',
    )
    // y la próxima vez va con la versión recargada (7)
    await act(async () => {
      fireEvent.click(create())
    })
    expect(api.createWorkAt.mock.calls[1]![0].room).toEqual({ areaId: 1, expectedVersion: 7 })
  })
})

// silencia el aviso de jsdom por el grid sin medir
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 1280,
  })
})
afterAll(() => {
  if (original) Object.defineProperty(HTMLElement.prototype, 'clientWidth', original)
})
