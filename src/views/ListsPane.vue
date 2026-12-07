<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { bzr } from '@/bazaar'
import { createList, myLists, nameOf, sharedLists, state, type ListView } from '@/data'
import { typing } from '@/keys'

const route = useRoute()
const router = useRouter()
const all = computed(() => [...myLists.value, ...sharedLists.value])
const cursor = ref(-1)
const newName = ref('')
const input = ref<HTMLInputElement>()
const error = ref('')

const left = (l: ListView) => l.items.filter((i) => !i.done).length
const href = (l: ListView) => `/l/${l.ownerId}/${l.id}`

function rowClass(l: ListView, i: number) {
  const active =
    route.name === 'home'
      ? i === cursor.value
      : route.params.owner === l.ownerId && route.params.id === l.id
  return active ? 'bg-cur' : 'hover:bg-cur/60'
}

async function create() {
  const name = newName.value.trim()
  if (!name) return
  error.value = ''
  try {
    const id = await createList(name)
    newName.value = ''
    await router.push(`/l/${state.me!.id}/${id}`)
  } catch (e) {
    console.log('createList', e)
    error.value = "couldn't create the list. try again."
  }
}

function onKey(e: KeyboardEvent) {
  if (route.name !== 'home' || typing(e)) return
  const n = all.value.length
  if (e.key === 'j' || e.key === 'ArrowDown') cursor.value = Math.min(n - 1, cursor.value + 1)
  else if (e.key === 'k' || e.key === 'ArrowUp') cursor.value = Math.max(0, cursor.value - 1)
  else if (e.key === 'Enter' && all.value[cursor.value])
    void router.push(href(all.value[cursor.value]))
  else if (e.key === 'n') input.value?.focus()
  else return
  e.preventDefault()
}
onMounted(() => addEventListener('keydown', onKey))
onUnmounted(() => removeEventListener('keydown', onKey))

function logOut() {
  bzr.logOut()
  location.assign('/')
}
</script>

<template>
  <nav class="min-h-0 flex-col border-rule md:border-r" aria-label="Lists">
    <div class="flex-1 overflow-y-auto px-2.5 py-3 md:py-5">
      <div class="flex items-center justify-between px-2.5 pb-3 md:pb-1">
        <h1 class="text-xl font-semibold md:text-xs md:text-soft">lists</h1>
        <button
          class="px-2 text-xl text-blue md:hidden"
          aria-label="New list"
          @click="input?.focus()"
        >
          +
        </button>
      </div>
      <p v-if="!all.length" class="px-2.5 py-2 text-soft">no lists yet. type a name below.</p>
      <RouterLink
        v-for="(l, i) in myLists"
        :key="l.id"
        :to="href(l)"
        class="flex gap-2.5 rounded px-2.5 py-3 md:py-1.5"
        :class="rowClass(l, i)"
      >
        <span class="truncate">{{ l.name }}</span>
        <span class="ml-auto shrink-0 text-soft">
          <span class="md:hidden">{{ left(l) }} left{{ l.people.length ? ' · shared' : '' }}</span>
          <span class="hidden md:inline">{{ left(l) }}/{{ l.items.length }}</span>
        </span>
      </RouterLink>
      <template v-if="sharedLists.length">
        <h2 class="px-2.5 pt-6 pb-1 text-xs font-semibold text-soft">shared with you</h2>
        <RouterLink
          v-for="(l, i) in sharedLists"
          :key="l.ownerId + l.id"
          :to="href(l)"
          class="flex gap-2.5 rounded px-2.5 py-3 md:py-1.5"
          :class="rowClass(l, myLists.length + i)"
        >
          <span class="truncate">{{ l.name }}</span>
          <span class="ml-auto shrink-0 truncate text-soft">
            <span class="md:hidden">from </span>{{ nameOf(l.ownerId) }}
          </span>
        </RouterLink>
      </template>
    </div>
    <form class="border-t border-rule px-5 py-3.5" @submit.prevent="create">
      <label class="flex items-center gap-2">
        <span class="text-blue" aria-hidden="true">&gt;</span>
        <input
          ref="input"
          v-model="newName"
          class="min-w-0 flex-1 bg-transparent focus-visible:outline-none"
          placeholder="new list"
          aria-label="New list name"
          maxlength="100"
          enterkeyhint="done"
          @keydown.esc="input?.blur()"
        />
      </label>
      <p v-if="error" role="alert" class="pt-2 text-warn">{{ error }}</p>
    </form>
    <p class="flex gap-3 px-5 pb-4 text-xs text-soft">
      <span class="truncate">{{ state.me?.name }}</span>
      <button class="ml-auto shrink-0 hover:text-ink" @click="logOut">log out</button>
    </p>
  </nav>
</template>
