import { createRouter, createWebHistory } from 'vue-router'

// App.vue lays out the panes from the route; nothing renders through RouterView
const none = { render: () => null }

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: none },
    { path: '/l/:owner/:id', name: 'list', component: none },
    { path: '/l/:owner/:id/share', name: 'share', component: none },
    { path: '/:rest(.*)', redirect: '/' }
  ]
})
