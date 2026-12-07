import { computed, reactive } from 'vue'
import {
  GranteeType,
  PermissionType,
  SendNotification,
  arrayMirrorSubscribeListener,
  type CollectionAPI,
  type Contact,
  type GrantedPermission,
  type Link,
  type Permission,
  type User
} from '@bzr/bazaar'
import { bzr } from './bazaar'

// One collection per owner holds their lists and items. A list doc's listId is its own ID,
// so one filter, { listId }, shares a list with everything in it.
export const TODOS = 'todos'
const LINK_LIMIT = 10

export type ListDoc = { id: string; listId: string; type: 'list'; name: string; createdAt: string }
export type ItemDoc = {
  id: string
  listId: string
  type: 'item'
  text: string
  done: boolean
  due: string | null
  doneBy: string | null
  createdAt: string
}
type TodoDoc = ListDoc | ItemDoc

export type Role = 'owner' | 'edit' | 'view'

export type ListView = {
  ownerId: string
  id: string
  name: string
  role: Role
  items: ItemDoc[]
  /** Everyone else in the list: grantees for the owner, the owner for everyone else */
  people: string[]
}

type Shared = { grantId: string; ownerId: string; listId: string; role: Role; docs: TodoDoc[] }

export const state = reactive({
  me: null as User | null,
  own: [] as TodoDoc[],
  shared: [] as Shared[],
  /** Grants on the user's own lists */
  grants: [] as Permission[],
  users: {} as Record<string, User>
})

const mine = bzr.collection<TodoDoc>(TODOS)
const contexts = new Map<string, Promise<CollectionAPI<TodoDoc>>>()
const unsubscribes = new Map<string, () => void>()

function collectionOf(ownerId: string): Promise<CollectionAPI<TodoDoc>> {
  if (ownerId === state.me?.id) return Promise.resolve(mine)
  let coll = contexts.get(ownerId)
  if (!coll) {
    coll = bzr.createContext({ ownerId }).then((ctx) => ctx.collection<TodoDoc>(TODOS))
    contexts.set(ownerId, coll)
  }
  return coll
}

const ROLE_TYPES = {
  edit: [PermissionType.READ, PermissionType.INSERT, PermissionType.UPDATE, PermissionType.DELETE],
  view: [PermissionType.READ]
}

function listIdOf(p: { filter?: unknown }): string | undefined {
  const id = (p.filter as { listId?: unknown } | undefined)?.listId
  return typeof id === 'string' ? id : undefined
}

export function roleOf(p: { types: PermissionType[] }): 'edit' | 'view' {
  return p.types.includes(PermissionType.INSERT) ? 'edit' : 'view'
}

export function loadUser(userId: string) {
  if (state.users[userId]) return
  bzr.social
    .getUser({ userId })
    .then((user) => (state.users[userId] = user))
    .catch(() => {})
}

export function nameOf(userId: string | null): string {
  if (!userId) return ''
  if (userId === state.me?.id) return 'you'
  return state.users[userId]?.name ?? '…'
}

async function follow(g: GrantedPermission) {
  const listId = listIdOf(g.permission)
  if (!listId || state.shared.some((s) => s.grantId === g.id)) return
  state.shared.push({
    grantId: g.id,
    ownerId: g.ownerId,
    listId,
    role: roleOf(g.permission),
    docs: []
  })
  const s = state.shared.find((x) => x.grantId === g.id)!
  loadUser(g.ownerId)
  const coll = await collectionOf(g.ownerId)
  unsubscribes.set(g.id, await coll.subscribeAll({ listId }, arrayMirrorSubscribeListener(s.docs)))
}

function unfollow(grantId: string) {
  unsubscribes.get(grantId)?.()
  unsubscribes.delete(grantId)
  const i = state.shared.findIndex((s) => s.grantId === grantId)
  if (i >= 0) state.shared.splice(i, 1)
}

export async function loadGrants() {
  state.grants = await bzr.permissions.list({
    collectionName: TODOS,
    granteeType: GranteeType.USER
  })
  for (const p of state.grants) if ('granteeId' in p) loadUser(p.granteeId)
}

let started = false
export async function start() {
  if (started) return
  started = true
  state.me = await bzr.social.getUser()
  state.users[state.me.id] = state.me
  await mine.subscribeAll({}, arrayMirrorSubscribeListener(state.own))
  await loadGrants()
  // Someone redeemed one of the user's links: they're in that list now
  await bzr.permissions.links.subscribe(
    { collectionName: TODOS },
    { onChange: () => void loadGrants() }
  )
  await bzr.permissions.granted.subscribe(
    { collectionName: TODOS },
    { onAdd: (g) => void follow(g), onDelete: (g) => unfollow(g.id) }
  )
  await Promise.all(
    (await bzr.permissions.granted.list({ collectionName: TODOS })).map((g) => follow(g))
  )
}

function byCreated(a: { createdAt: string }, b: { createdAt: string }) {
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
}

function itemsOf(docs: TodoDoc[], listId: string): ItemDoc[] {
  return docs
    .filter((d): d is ItemDoc => d.type === 'item' && d.listId === listId)
    .sort((a, b) => Number(a.done) - Number(b.done) || byCreated(a, b))
}

export const myLists = computed<ListView[]>(() =>
  state.own
    .filter((d): d is ListDoc => d.type === 'list')
    .sort(byCreated)
    .map((l) => ({
      ownerId: state.me!.id,
      id: l.id,
      name: l.name,
      role: 'owner',
      items: itemsOf(state.own, l.id),
      people: state.grants.flatMap((p) =>
        listIdOf(p) === l.id && 'granteeId' in p ? [p.granteeId] : []
      )
    }))
)

export const sharedLists = computed<ListView[]>(() => {
  const out: ListView[] = []
  for (const s of state.shared) {
    // The same list can come twice (a link and a direct share): keep the stronger role
    const seen = out.find((l) => l.ownerId === s.ownerId && l.id === s.listId)
    if (seen) {
      if (s.role === 'edit') seen.role = 'edit'
      continue
    }
    const list = s.docs.find((d): d is ListDoc => d.type === 'list')
    out.push({
      ownerId: s.ownerId,
      id: s.listId,
      name: list?.name ?? '…',
      role: s.role,
      items: itemsOf(s.docs, s.listId),
      people: [s.ownerId]
    })
  }
  return out
})

export function findList(ownerId: string, id: string): ListView | undefined {
  return [...myLists.value, ...sharedLists.value].find((l) => l.ownerId === ownerId && l.id === id)
}

// ---- Lists and items

export async function createList(name: string): Promise<string> {
  const id = crypto.randomUUID()
  await mine.insertOne({ id, listId: id, type: 'list', name, createdAt: '$now' })
  return id
}

export async function deleteList(list: ListView) {
  for (const p of state.grants) if (listIdOf(p) === list.id) await bzr.permissions.delete(p.id)
  for (const l of await linksOf(list)) await bzr.permissions.links.delete(l.id)
  await mine.deleteAll({ listId: list.id })
  await loadGrants()
}

export async function addItem(list: ListView, text: string, due: string | null) {
  const coll = await collectionOf(list.ownerId)
  await coll.insertOne({
    id: crypto.randomUUID(),
    listId: list.id,
    type: 'item',
    text,
    done: false,
    due,
    doneBy: null,
    createdAt: '$now'
  })
}

export async function toggleItem(list: ListView, item: ItemDoc) {
  const coll = await collectionOf(list.ownerId)
  await coll.updateOne(item.id, { done: !item.done, doneBy: item.done ? null : state.me!.id })
}

export async function editItem(list: ListView, item: ItemDoc, text: string, due: string | null) {
  const coll = await collectionOf(list.ownerId)
  await coll.updateOne(item.id, { text, due })
}

export async function deleteItem(list: ListView, item: ItemDoc) {
  const coll = await collectionOf(list.ownerId)
  await coll.deleteOne(item.id)
}

// ---- Sharing (owner only)

export function grantsOf(list: ListView) {
  return state.grants.filter(
    (p): p is Permission & { granteeId: string } => listIdOf(p) === list.id && 'granteeId' in p
  )
}

export async function share(list: ListView, userId: string, role: 'edit' | 'view') {
  await bzr.permissions.create(
    {
      collectionName: TODOS,
      granteeType: GranteeType.USER,
      granteeId: userId,
      types: ROLE_TYPES[role],
      filter: { listId: list.id }
    },
    {
      createNotification: true,
      sendMessage: SendNotification.INVITE_ONLY,
      message: `${state.me?.name} shared the list "${list.name.slice(0, 100)}" with you on Brisk`
    }
  )
  await loadGrants()
}

export async function setRole(
  list: ListView,
  grant: Permission & { granteeId: string },
  role: 'edit' | 'view' | 'remove'
) {
  await bzr.permissions.delete(grant.id)
  if (role !== 'remove') {
    await bzr.permissions.create({
      collectionName: TODOS,
      granteeType: GranteeType.USER,
      granteeId: grant.granteeId,
      types: ROLE_TYPES[role],
      filter: { listId: list.id }
    })
  }
  await loadGrants()
}

export async function linksOf(list: ListView): Promise<Link[]> {
  const links = await bzr.permissions.links.list({ collectionName: TODOS })
  return links.filter((l) => listIdOf(l.permission) === list.id)
}

export function createLink(list: ListView, role: 'edit' | 'view') {
  return bzr.permissions.links.create(
    { collectionName: TODOS, types: ROLE_TYPES[role], filter: { listId: list.id } },
    list.name.slice(0, 30),
    LINK_LIMIT
  )
}

export function deleteLink(linkId: string) {
  return bzr.permissions.links.delete(linkId)
}

/** Calls back when someone redeems a link */
export function watchLinks(onChange: () => void) {
  return bzr.permissions.links.subscribe({ collectionName: TODOS }, { onChange })
}

export function contacts(): Promise<Contact[]> {
  return bzr.social.contacts.list()
}

export function findPeople(onClose: () => void) {
  bzr.social.openPopup(null, onClose)
}
