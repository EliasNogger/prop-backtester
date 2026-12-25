// Where a request stands, for the views.
import { ApiError } from './api'

type Failed = { status: 'error'; detail: string; /** 0: no answer at all. */ httpStatus: number }
export type Async<T> = { status: 'idle' | 'loading' } | { status: 'done'; data: T } | Failed
export const failure = (e: unknown): Failed => ({ status: 'error', detail: e instanceof Error ? e.message : `${e}`, httpStatus: e instanceof ApiError ? e.status : 0 })
