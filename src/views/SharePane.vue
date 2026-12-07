<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { Contact, Link } from '@bzr/bazaar'
import {
  contacts,
  createLink,
  deleteLink,
  findPeople,
  grantsOf,
  linksOf,
  loadGrants,
  nameOf,
  roleOf,
  setRole,
  share,
  state,
  watchLinks,
  type ListView
} from '@/data'
import { typing } from '@/keys'

const props = defineProps<{ list: ListView }>()
const router = useRouter()

const people = ref<Contact[]>([])
const links = ref<Link[]>([])
const addAs = ref<'edit' | 'view'>('edit')
const linkAs = ref<'edit' | 'view'>('edit')
const copied = ref('')
const manual = ref('')
const error = ref('')

const listHref = computed(() => `/l/${props.list.ownerId}/${props.list.id}`)
const grants = computed(() => grantsOf(props.list))
const addable = computed(() =>
  people.value.filter(
    (c) => c.user.id !== state.me?.id && !grants.value.some((g) => g.granteeId === c.user.id)
  )
)

async function attempt(f: () => Promise<unknown>, failure: string) {
  error.value = ''
  try {
    await f()
  } catch (e) {
    console.log(failure, e)
    error.value = failure
  }
}

function refresh() {
  return attempt(async () => {
    ;[people.value, links.value] = await Promise.all([
      contacts(),
      linksOf(props.list),
      loadGrants()
    ])
  }, "couldn't load sharing. try again.")
}

function changeRole(grant: (typeof grants.value)[number], e: Event) {
  const role = (e.target as HTMLSelectElement).value as 'edit' | 'view' | 'remove'
  void attempt(() => setRole(props.list, grant, role), "couldn't change access. try again.")
}

function add(c: Contact) {
  void attempt(() => share(props.list, c.user.id, addAs.value), "couldn't share. try again.")
}

function newLink() {
  void attempt(async () => {
    await createLink(props.list, linkAs.value)
    links.value = await linksOf(props.list)
  }, "couldn't create a link. try again.")
}

function revoke(link: Link) {
  void attempt(async () => {
    await deleteLink(link.id)
    links.value = await linksOf(props.list)
  }, "couldn't revoke the link. try again.")
}

async function copy(link: Link) {
  manual.value = ''
  try {
    await navigator.clipboard.writeText(link.url)
    copied.value = link.id
    setTimeout(() => (copied.value = ''), 2000)
  } catch {
    manual.value = link.url
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || typing(e)) return
  e.preventDefault()
  void router.push(listHref.value)
}

let stopWatching: (() => void) | undefined
onMounted(async () => {
  addEventListener('keydown', onKey)
  await refresh()
  // Someone redeemed a link: they're in the list now
  stopWatching = await watchLinks(() => void refresh())
})
onUnmounted(() => {
  removeEventListener('keydown', onKey)
  stopWatching?.()
})
watch(() => props.list.id, refresh)
</script>

<template>
  <aside
    class="flex min-h-0 flex-col overflow-y-auto border-rule px-2.5 py-3 md:border-l md:py-5"
    aria-label="Share"
  >
    <RouterLink :to="listHref" class="px-2.5 text-soft">
      ← <span class="md:hidden">{{ list.name }}</span><span class="hidden md:inline">close</span>
    </RouterLink>
    <h2 class="px-2.5 pt-3 pb-2 text-xl font-semibold break-words md:pt-4 md:text-xs md:text-soft">
      share {{ list.name }}
    </h2>

    <h3 class="px-2.5 pt-3 pb-1 text-xs font-semibold text-soft">who has access</h3>
    <div class="flex gap-2.5 px-2.5 py-2 md:py-1">
      <span>you</span><span class="ml-auto text-soft">owner</span>
    </div>
    <div v-for="g in grants" :key="g.id" class="flex gap-2.5 px-2.5 py-2 md:py-1">
      <span class="truncate">{{ nameOf(g.granteeId) }}</span>
      <label class="ml-auto shrink-0 text-soft">
        <select
          :value="roleOf(g)"
          :aria-label="`Access for ${nameOf(g.granteeId)}`"
          @change="changeRole(g, $event)"
        >
          <option value="edit">edit</option>
          <option value="view">view</option>
          <option value="remove">remove</option>
        </select>
        ▾
      </label>
    </div>

    <h3 class="flex px-2.5 pt-5 pb-1 text-xs font-semibold text-soft">
      add a contact
      <label class="ml-auto font-normal">
        as
        <select v-model="addAs" class="text-ink" aria-label="Access for new people">
          <option value="edit">edit</option>
          <option value="view">view</option>
        </select>
        ▾
      </label>
    </h3>
    <p v-if="!addable.length" class="px-2.5 py-2 text-soft md:py-1">no contacts to add.</p>
    <button
      v-for="c in addable"
      :key="c.id"
      class="flex gap-2.5 rounded px-2.5 py-2 text-left hover:bg-cur md:py-1"
      @click="add(c)"
    >
      <span class="text-blue" aria-hidden="true">+</span>
      <span class="truncate">{{ c.user.name }}</span>
    </button>
    <button
      class="rounded px-2.5 py-2 text-left text-soft hover:bg-cur md:py-1"
      @click="findPeople(refresh)"
    >
      find people on Bazaar ↗
    </button>

    <h3 class="px-2.5 pt-5 pb-1 text-xs font-semibold text-soft">invite links</h3>
    <p class="px-2.5 pb-1 text-soft">anyone signed in who opens a link joins the list.</p>
    <div v-for="l in links" :key="l.id" class="flex flex-wrap gap-x-4 px-2.5 py-2 md:py-1">
      <span>{{ roleOf(l.permission) }} · {{ l.users.length }} of {{ l.limit }} used</span>
      <span class="flex gap-3">
        <button class="text-blue" @click="copy(l)">
          [{{ copied === l.id ? 'copied' : 'copy link' }}]
        </button>
        <button class="text-soft hover:text-warn" @click="revoke(l)">[revoke]</button>
      </span>
    </div>
    <input
      v-if="manual"
      :value="manual"
      readonly
      class="mx-2.5 my-1 rounded border border-rule bg-transparent px-2 py-1 text-xs"
      aria-label="Invite link, copy it from here"
      @focus="($event.target as HTMLInputElement).select()"
    />
    <div class="flex gap-2.5 px-2.5 py-2 md:py-1">
      <button class="text-blue" @click="newLink">[new link]</button>
      <label class="text-soft">
        as
        <select v-model="linkAs" class="text-ink" aria-label="Access for link">
          <option value="edit">edit</option>
          <option value="view">view</option>
        </select>
        ▾
      </label>
    </div>
    <p v-if="error" role="alert" class="px-2.5 pt-2 text-warn">{{ error }}</p>
  </aside>
</template>
