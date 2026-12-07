<script setup lang="ts">
import { bzr } from '@/bazaar'
</script>

<template>
  <main class="mx-auto flex h-full max-w-xl flex-col justify-center gap-7 px-6 py-10">
    <h1 class="text-2xl font-semibold"><span class="text-blue">[x]</span> Brisk</h1>
    <p class="text-soft">
      Todo lists in plain text. Share one with the people you live or work with, and every tick
      shows up on their screen right away.
    </p>
    <div class="flex flex-col gap-1 rounded border border-rule px-4 py-3" aria-hidden="true">
      <span
        ><span class="text-soft">[ ]</span> coffee beans <span class="text-blue">@sat</span></span
      >
      <span><span class="text-soft">[ ]</span> bread</span>
      <span class="text-dim"><span class="text-blue">[x]</span> oat milk — mira</span>
    </div>
    <button class="self-start font-semibold text-blue" @click="bzr.login()">
      [continue with Bazaar]
    </button>
    <p class="text-xs text-soft">
      Your lists live in your own
      <a href="https://bzr.dev" class="underline hover:text-ink">Bazaar</a> account.
    </p>
  </main>
</template>
