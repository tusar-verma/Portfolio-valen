import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const revalidateTag = vi.fn()
vi.mock('next/cache', () => ({ revalidateTag: (...a: unknown[]) => revalidateTag(...a) }))

const afterCb = vi.fn((cb: () => unknown) => void cb())
vi.mock('next/server', () => ({ after: (cb: () => unknown) => afterCb(cb) }))

import { revalidateTags } from './revalidate'

type Req = Parameters<typeof revalidateTags>[1]
const mkReq = (over: Partial<Req> & { context?: Record<string, unknown> } = {}) =>
  ({ context: {}, ...over }) as Req

beforeEach(() => {
  vi.useFakeTimers()
  revalidateTag.mockReset()
  afterCb.mockClear()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('revalidateTags', () => {
  it("A-15': sends each tag with the 'max' profile when there is no transaction", () => {
    revalidateTags(['a', 'b'], mkReq())
    expect(revalidateTag).toHaveBeenCalledWith('a', 'max')
    expect(revalidateTag).toHaveBeenCalledWith('b', 'max')
    expect(console.log).toHaveBeenCalledWith('[revalidate] tags=a,b')
  })
  it("A-15': does nothing with context.disableRevalidate", () => {
    revalidateTags(['a'], mkReq({ context: { disableRevalidate: true } }))
    expect(revalidateTag).not.toHaveBeenCalled()
  })
  it("A-15' AC-flow-16: with context.collectTags (content actions) it only collects the tags, for updateTag", () => {
    const collectTags = new Set<string>(['x'])
    revalidateTags(['a', 'x'], mkReq({ transactionID: 1, context: { collectTags } } as never))
    expect([...collectTags]).toEqual(['x', 'a'])
    expect(revalidateTag).not.toHaveBeenCalled()
    expect(afterCb).not.toHaveBeenCalled()
  })
  it("A-15': does nothing with an empty list", () => {
    revalidateTags([], mkReq())
    expect(revalidateTag).not.toHaveBeenCalled()
  })
  it("A-15': tolerates a missing context", () => {
    revalidateTags(['a'], { transactionID: undefined } as unknown as Req)
    expect(revalidateTag).toHaveBeenCalledTimes(1)
  })
  it("A-15': defers (inside after()) until the transaction ends and sends deduplicated tags once", async () => {
    const req = mkReq({ transactionID: 1 })
    revalidateTags(['a', 'b'], req)
    revalidateTags(['b', 'c'], req)
    expect(afterCb).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(50)
    expect(revalidateTag).not.toHaveBeenCalled()
    delete req.transactionID // commit
    await vi.advanceTimersByTimeAsync(10)
    expect(revalidateTag.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c'])
    await vi.advanceTimersByTimeAsync(100)
    expect(revalidateTag).toHaveBeenCalledTimes(3)
  })
  it("A-15': flushes anyway after the maximum wait", async () => {
    const req = mkReq({ transactionID: 1 })
    revalidateTags(['a'], req)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(revalidateTag).toHaveBeenCalledWith('a', 'max')
  })
  it("A-15': without a Next request scope (after() throws) it still defers and flushes", async () => {
    afterCb.mockImplementationOnce(() => {
      throw new Error('after was called outside a request scope')
    })
    const req = mkReq({ transactionID: 1 })
    revalidateTags(['a'], req)
    delete req.transactionID
    await vi.advanceTimersByTimeAsync(10)
    expect(revalidateTag).toHaveBeenCalledWith('a', 'max')
  })
  it("A-15': ignores the missing static generation store outside Next", () => {
    revalidateTag.mockImplementation(() => {
      throw new Error('Invariant: static generation store missing in revalidateTag a')
    })
    expect(() => revalidateTags(['a'], mkReq())).not.toThrow()
    expect(console.error).not.toHaveBeenCalled()
  })
  it("A-15': logs but does not throw on other errors", () => {
    revalidateTag.mockImplementation(() => {
      throw new Error('boom')
    })
    expect(() => revalidateTags(['a'], mkReq())).not.toThrow()
    expect(console.error).toHaveBeenCalledWith('[revalidate] error=boom')
    revalidateTag.mockImplementation(() => {
      throw 'x'
    })
    revalidateTags(['a'], mkReq())
    expect(console.error).toHaveBeenCalledWith('[revalidate] error=x')
  })
})
