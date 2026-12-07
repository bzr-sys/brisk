<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { bzr, signInReturning } from './bazaar'
import { findList, start } from './data'
import LoginView from './views/LoginView.vue'
import ListsPane from './views/ListsPane.vue'
import ListPane from './views/ListPane.vue'
import SharePane from './views/SharePane.vue'

const route = useRoute()
const loaded = ref(false)
const authed = ref(false)
const failed = ref(false)

const list = computed(() =>
  route.name === 'home' ? undefined : findList(String(route.params.owner), String(route.params.id))
)

const columns = computed(() =>
  route.name === 'share' && list.value?.role === 'owner'
    ? 'md:grid-cols-[15rem_1fr_19rem]'
    : 'md:grid-cols-[15rem_1fr]'
)

const hints = computed(() => {
  if (route.name === 'home') return ['j k move', 'enter open', 'n new list']
  if (route.name === 'share') return ['esc close']
  const h = ['j k move', 'esc back']
  if (list.value?.role !== 'view') h.unshift('n new', 'x done', 'e edit', 'd delete', '@ due date')
  if (list.value?.role === 'owner') h.push('s share')
  return h
})

async function init() {
  if (bzr.isLoggedIn()) {
    try {
      await start()
      authed.value = true
    } catch (e) {
      console.log('start', e)
      failed.value = true
    }
  }
  loaded.value = true
}
void init()

bzr.onLogin(async () => {
  // Drop Bazaar's one-time sign-in code from the address bar
  if (signInReturning) history.replaceState(history.state, '', window.location.pathname)
  await init()
})

function reload() {
  location.reload()
}
</script>

<template>
  <p v-if="!loaded" class="grid h-full place-items-center text-soft">loading…</p>
  <div v-else-if="failed" class="grid h-full place-items-center px-6 text-center">
    <p>
      couldn't reach Bazaar.<br />
      <button class="mt-3 text-blue" @click="reload">[try again]</button>
    </p>
  </div>
  <LoginView v-else-if="!authed" />
  <div v-else class="flex h-full flex-col">
    <div class="grid min-h-0 flex-1" :class="columns">
      <ListsPane :class="route.name === 'home' ? 'flex' : 'hidden md:flex'" />
      <ListPane :list="list" :class="route.name === 'list' ? 'flex' : 'hidden md:flex'" />
      <SharePane v-if="route.name === 'share' && list?.role === 'owner'" :list="list" />
    </div>
    <footer class="hidden gap-5 border-t border-rule px-4 py-2 text-xs text-soft md:flex">
      <span v-for="h in hints" :key="h">
        <b class="rounded-sm bg-rule px-1 font-semibold text-ink">{{
          h.split(' ').slice(0, -1).join(' ')
        }}</b>
        {{ h.split(' ').slice(-1)[0] }}
      </span>
    </footer>
  </div>
</template>
