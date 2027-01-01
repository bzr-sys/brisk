import { computed, effectScope, reactive, shallowRef, watchEffect } from 'vue'
import {
  GranteeType,
  OrderByType,
  PermissionType,
  SendNotification,
  type Contact,
  type Link,
  type Permission,
  type User
} from '@bzr/bazaar'
import { createBazaar } from '@bzr/bazaar/vue'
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

export const state = reactive({
  me: null as User | null,
  /** Grants on the user's own lists */
  grants: [] as Permission[],
  users: {} as Record<string, User>
})

const { useCollection, useShared } = createBazaar(bzr)
// Open items first, then oldest first; lists by age
const orderBy = { done: OrderByType.ASC, createdAt: OrderByType.ASC }
const live = shallowRef<{
  own: ReturnType<typeof useCollection<TodoDoc>>
  shared: ReturnType<typeof useShared<TodoDoc>>
} | null>(null)

function writesTo(ownerId: string) {
  return ownerId === state.me?.id ? live.value!.own : live.value!.shared.writesFor(ownerId)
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
  live.value = effectScope(true).run(() => ({
    own: useCollection<TodoDoc>(TODOS, {}, { orderBy }),
    shared: useShared<TodoDoc>(TODOS, { orderBy })
  }))!
  await loadGrants()
  // Someone redeemed one of the user's links: they're in that list now
  await bzr.permissions.links.subscribe(
    { collectionName: TODOS },
    { onChange: () => void loadGrants() }
  )
}

function itemsOf(docs: readonly TodoDoc[], listId: string): ItemDoc[] {
  return docs.filter((d): d is ItemDoc => d.type === 'item' && d.listId === listId)
}

export const myLists = computed<ListView[]>(() => {
  const docs = live.value?.own.docs.value ?? []
  return docs
    .filter((d): d is ListDoc => d.type === 'list')
    .map((l) => ({
      ownerId: state.me!.id,
      id: l.id,
      name: l.name,
      role: 'owner',
      items: itemsOf(docs, l.id),
      people: state.grants.flatMap((p) =>
        listIdOf(p) === l.id && 'granteeId' in p ? [p.granteeId] : []
      )
    }))
})

export const sharedLists = computed<ListView[]>(() => {
  const entries = live.value?.shared.docs.value ?? []
  return entries.flatMap((e) => {
    if (e.doc.type !== 'list') return []
    const list = e.doc
    return [
      {
        ownerId: e.ownerId,
        id: list.id,
        name: list.name,
        // Of every grant that reaches it: shared twice (a link and a direct share), the stronger one
        role: roleOf(e),
        items: entries.flatMap((x) =>
          x.ownerId === e.ownerId && x.doc.type === 'item' && x.doc.listId === list.id
            ? [x.doc]
            : []
        ),
        people: [e.ownerId]
      }
    ]
  })
})

// Shared lists show their owner's name
watchEffect(() => {
  for (const l of sharedLists.value) loadUser(l.ownerId)
})

export function findList(ownerId: string, id: string): ListView | undefined {
  return [...myLists.value, ...sharedLists.value].find((l) => l.ownerId === ownerId && l.id === id)
}

// ---- Lists and items

export async function createList(name: string): Promise<string> {
  const id = crypto.randomUUID()
  await live.value!.own.insert({ id, listId: id, type: 'list', name, createdAt: '$now' })
  return id
}

export async function deleteList(list: ListView) {
  for (const p of state.grants) if (listIdOf(p) === list.id) await bzr.permissions.delete(p.id)
  for (const l of await linksOf(list)) await bzr.permissions.links.delete(l.id)
  await bzr.collection<TodoDoc>(TODOS).deleteAll({ listId: list.id })
  await loadGrants()
}

export async function addItem(list: ListView, text: string, due: string | null) {
  await writesTo(list.ownerId).insert({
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
  await writesTo(list.ownerId).update(item.id, {
    done: !item.done,
    doneBy: item.done ? null : state.me!.id
  })
}

export async function editItem(list: ListView, item: ItemDoc, text: string, due: string | null) {
  await writesTo(list.ownerId).update(item.id, { text, due })
}

export async function deleteItem(list: ListView, item: ItemDoc) {
  await writesTo(list.ownerId).remove(item.id)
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
