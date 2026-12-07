<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  addItem,
  deleteItem,
  deleteList,
  editItem,
  loadUser,
  nameOf,
  toggleItem,
  type ItemDoc,
  type ListView
} from '@/data'
import { formatDue, splitDue } from '@/due'
import { typing } from '@/keys'

const props = defineProps<{ list?: ListView }>()
const route = useRoute()
const router = useRouter()

const cursor = ref(-1)
const newText = ref('')
const addInput = ref<HTMLInputElement>()
const editing = ref<string | null>(null)
const draft = ref('')
const editInput = ref<HTMLInputElement | null>(null)
const confirming = ref(false)
const error = ref('')

const canEdit = computed(() => !!props.list && props.list.role !== 'view')
const owner = computed(() => props.list?.role === 'owner')
const listHref = computed(() => (props.list ? `/l/${props.list.ownerId}/${props.list.id}` : '/'))
// Who ticked what only matters when someone else is in the list
const showWho = computed(() => !!props.list && props.list.people.length > 0)

const meta = computed(() => {
  const l = props.list!
  const left = `${l.items.filter((i) => !i.done).length} left`
  if (l.role === 'owner')
    return l.people.length
      ? `${left} · shared with ${l.people.map(nameOf).join(', ')}`
      : `${left} · only you`
  return `${left} · ${nameOf(l.ownerId)}'s list · you can ${l.role}`
})

watch(
  () => props.list?.id,
  () => {
    cursor.value = -1
    editing.value = null
    confirming.value = false
    error.value = ''
  }
)

watchEffect(() => {
  for (const item of props.list?.items ?? []) if (item.doneBy) loadUser(item.doneBy)
})

async function attempt(f: () => Promise<unknown>, failure: string) {
  error.value = ''
  try {
    await f()
  } catch (e) {
    console.log(failure, e)
    error.value = failure
  }
}

async function add() {
  const { text, due } = splitDue(newText.value)
  if (!text || !props.list) return
  const list = props.list
  newText.value = ''
  await attempt(() => addItem(list, text, due), "couldn't add the item. try again.")
}

function toggle(item: ItemDoc) {
  if (!canEdit.value) return
  void attempt(() => toggleItem(props.list!, item), "couldn't save. try again.")
}

async function startEdit(item: ItemDoc) {
  if (!canEdit.value) return
  cursor.value = props.list!.items.indexOf(item)
  draft.value = item.text + (item.due ? ` @${item.due}` : '')
  editing.value = item.id
  await nextTick()
  editInput.value?.focus()
}

function save(item: ItemDoc) {
  if (editing.value !== item.id) return
  editing.value = null
  const { text, due } = splitDue(draft.value)
  if (!text || (text === item.text && due === item.due)) return
  void attempt(() => editItem(props.list!, item, text, due), "couldn't save. try again.")
}

function remove(item: ItemDoc) {
  editing.value = null
  void attempt(() => deleteItem(props.list!, item), "couldn't delete. try again.")
}

async function removeList() {
  const list = props.list!
  confirming.value = false
  await attempt(async () => {
    await deleteList(list)
    await router.push('/')
  }, "couldn't delete the list. try again.")
}

function onKey(e: KeyboardEvent) {
  if (route.name !== 'list' || !props.list || typing(e)) return
  const items = props.list.items
  const item = items[cursor.value]
  if (e.key === 'j' || e.key === 'ArrowDown')
    cursor.value = Math.min(items.length - 1, cursor.value + 1)
  else if (e.key === 'k' || e.key === 'ArrowUp') cursor.value = Math.max(0, cursor.value - 1)
  else if ((e.key === 'x' || e.key === ' ') && item) toggle(item)
  else if ((e.key === 'e' || e.key === 'Enter') && item) void startEdit(item)
  else if ((e.key === 'd' || e.key === 'Delete') && item && canEdit.value) remove(item)
  else if (e.key === 'n' || e.key === '@') {
    addInput.value?.focus()
    if (e.key === '@') newText.value += newText.value.endsWith(' ') || !newText.value ? '@' : ' @'
  } else if (e.key === 's' && owner.value) void router.push(`${listHref.value}/share`)
  else if (e.key === 'Escape') void router.push('/')
  else return
  e.preventDefault()
}
onMounted(() => addEventListener('keydown', onKey))
onUnmounted(() => removeEventListener('keydown', onKey))
</script>

<template>
  <section class="min-h-0 flex-col" :aria-label="list?.name ?? 'List'">
    <p v-if="route.name === 'home'" class="m-auto px-6 text-center text-soft">
      pick a list, or press <b class="text-ink">n</b> to start one.
    </p>
    <div v-else-if="!list" class="m-auto px-6 text-center text-soft">
      <p>this list isn't here. it may have been deleted or unshared.</p>
      <RouterLink to="/" class="mt-3 inline-block text-blue">← lists</RouterLink>
    </div>
    <template v-else>
      <header class="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 px-5 pt-3 md:px-6 md:pt-5">
        <RouterLink to="/" class="text-soft md:hidden">← lists</RouterLink>
        <span v-if="owner" class="ml-auto flex gap-4 md:order-last">
          <RouterLink :to="`${listHref}/share`" class="text-blue">share</RouterLink>
          <button class="text-soft hover:text-warn" @click="confirming = true">delete</button>
        </span>
        <div class="flex w-full flex-wrap items-baseline gap-x-3.5 gap-y-1 pt-2 md:w-auto md:pt-0">
          <h1 class="text-xl font-semibold break-words">{{ list.name }}</h1>
          <span class="text-[13px] text-soft">{{ meta }}</span>
        </div>
        <p v-if="confirming" class="order-last flex w-full flex-wrap gap-3 pt-3" role="alert">
          delete this list for everyone?
          <button class="text-warn" @click="removeList">[delete]</button>
          <button class="text-soft" @click="confirming = false">[keep]</button>
        </p>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-2.5 py-3 md:px-3.5">
        <p v-if="!list.items.length" class="px-2.5 py-2 text-soft">
          {{ canEdit ? 'nothing here yet. add the first item below.' : 'nothing here yet.' }}
        </p>
        <ul>
          <li
            v-for="(item, i) in list.items"
            :key="item.id"
            class="flex items-center gap-2.5 rounded px-2.5 py-2.5 md:py-1.5"
            :class="[i === cursor && 'bg-cur', item.done && 'text-dim']"
          >
            <button
              class="shrink-0 disabled:cursor-default"
              :class="item.done ? 'text-blue' : 'text-soft'"
              :disabled="!canEdit"
              :aria-label="`${item.done ? 'Mark not done' : 'Mark done'}: ${item.text}`"
              @click="toggle(item)"
            >
              {{ item.done ? '[x]' : '[ ]' }}
            </button>
            <form
              v-if="editing === item.id"
              class="flex min-w-0 flex-1 gap-2.5"
              @submit.prevent="save(item)"
            >
              <input
                :ref="(el) => (editInput = el as HTMLInputElement | null)"
                v-model="draft"
                class="min-w-0 flex-1 bg-transparent text-ink focus-visible:outline-none"
                aria-label="Edit item"
                enterkeyhint="done"
                @keydown.esc="editing = null"
                @blur="save(item)"
              />
              <button
                type="button"
                class="shrink-0 text-warn"
                @mousedown.prevent
                @click="remove(item)"
              >
                del
              </button>
            </form>
            <template v-else>
              <span
                class="min-w-0 flex-1 break-words"
                :class="[item.done && 'line-through', canEdit && 'cursor-text']"
                @click="startEdit(item)"
                >{{ item.text }}</span
              >
              <span
                v-if="item.due && !item.done"
                class="shrink-0"
                :class="formatDue(item.due).late ? 'text-warn' : 'text-blue'"
                >@{{ formatDue(item.due).label }}</span
              >
              <span v-if="item.done && showWho" class="shrink-0 text-soft">{{
                nameOf(item.doneBy)
              }}</span>
            </template>
          </li>
        </ul>
        <p v-if="error" role="alert" class="px-2.5 pt-2 text-warn">{{ error }}</p>
      </div>

      <form v-if="canEdit" class="border-t border-rule px-5 py-3.5 md:px-6" @submit.prevent="add">
        <label class="flex items-center gap-2">
          <span class="text-blue" aria-hidden="true">&gt;</span>
          <input
            ref="addInput"
            v-model="newText"
            class="min-w-0 flex-1 bg-transparent focus-visible:outline-none"
            placeholder="add item, @day for due"
            aria-label="New item"
            maxlength="500"
            enterkeyhint="done"
            @keydown.esc="addInput?.blur()"
          />
        </label>
      </form>
    </template>
  </section>
</template>
