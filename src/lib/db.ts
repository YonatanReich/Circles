import type { Block, Goal, Importance, Occurrence, Recurrence, Round, Tag, Task, Tone } from '../domain/types'
import { localDb } from './localDb'
import { isSupabaseConfigured } from './supabase'
import { supabaseDb } from './supabaseDb'

export interface TaskInput {
  title: string
  description: string | null
  deadline: string
  importance: Importance
  recurrence: Recurrence | null
  /** Only ever written for a task whose deadline has already passed. */
  failureReason?: string | null
  goalIds: string[]
  tagIds: string[]
  /** Checklist items typed while creating, before the task has an id. */
  subtaskTitles?: string[]
}

export interface GoalInput {
  name: string
  description: string | null
  deadline: string | null
  color: Tone
}

export interface TagInput {
  name: string
  color: Tone
}

export interface Board {
  tasks: Task[]
  goals: Goal[]
  tags: Tag[]
  occurrences: Occurrence[]
  rounds: Round[]
  blocks: Block[]
}

/**
 * The whole board loads in one shot rather than per-entity. A personal to-do
 * list is a few hundred rows at most, so paging buys nothing and costs every
 * mutation an invalidation puzzle.
 */
export interface Db {
  readonly kind: 'supabase' | 'local'
  init(): Promise<void>
  load(): Promise<Board>

  /**
   * Takes the task whole, ids and all, as built by `taskFromInput`, so the
   * optimistic cache, the browser store and Postgres hold the very same ids —
   * a new task can be shown, scheduled and its subtasks ticked before the
   * insert returns.
   */
  createTask(task: Task): Promise<void>
  updateTask(id: string, patch: Partial<TaskInput>): Promise<void>
  deleteTask(id: string): Promise<void>
  setTaskCompleted(id: string, completed: boolean): Promise<void>
  /** Ticks or un-ticks one dated instance of a recurring task. */
  setOccurrence(taskId: string, date: string, done: boolean): Promise<void>
  /**
   * Notes why one dated instance was missed. Writes an occurrence row with no
   * completion, which is how a miss is distinguished from a day never reached.
   */
  setOccurrenceReason(taskId: string, date: string, reason: string | null): Promise<void>

  createGoal(input: GoalInput): Promise<void>
  updateGoal(id: string, patch: Partial<GoalInput>): Promise<void>
  deleteGoal(id: string): Promise<void>

  createTag(input: TagInput): Promise<void>
  updateTag(id: string, patch: Partial<TagInput>): Promise<void>
  deleteTag(id: string): Promise<void>

  addSubtask(taskId: string, title: string): Promise<void>
  setSubtaskDone(id: string, done: boolean): Promise<void>
  deleteSubtask(id: string): Promise<void>

  /** Insert or overwrite by id — creating and editing a round are one call. */
  saveRound(round: Round): Promise<void>
  deleteRound(id: string): Promise<void>

  /** Insert or overwrite by id — placing, moving and resizing a block are one call. */
  saveBlock(block: Block): Promise<void>
  deleteBlock(id: string): Promise<void>
}

/** A new task, ids minted here, before anything is stored. */
export function taskFromInput(input: TaskInput, id: string = crypto.randomUUID()): Task {
  return {
    id,
    title: input.title,
    description: input.description,
    deadline: input.deadline,
    importance: input.importance,
    completedAt: null,
    recurrence: input.recurrence,
    failureReason: null,
    createdAt: new Date().toISOString(),
    goalIds: input.goalIds,
    tagIds: input.tagIds,
    subtasks: (input.subtaskTitles ?? []).map((title, position) => ({
      id: crypto.randomUUID(),
      taskId: id,
      title,
      done: false,
      position,
    })),
  }
}

/**
 * `?local` forces the browser store even when credentials are present, so the
 * UI can be exercised (with `?local&seed`) without writing to the real
 * database. Development only — it is compiled out of a production build.
 */
const forceLocal =
  import.meta.env.DEV &&
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).has('local')

/**
 * Supabase is the real backend. The local store is a development fallback so
 * `npm run dev` works before any credentials exist — it is per-browser and
 * does not sync, and the app says so in the header when it is active.
 */
export const db: Db = isSupabaseConfigured && !forceLocal ? supabaseDb : localDb
