<script setup>
import ClubBrand from '@/components/ClubBrand.vue'
</script>

<template>
  <main class="auth-layout">
    <el-card shadow="never" class="auth-card">
      <ClubBrand />
      <slot />
    </el-card>
  </main>
</template>

<style>
.auth-layout { display:flex; min-height:100dvh; background:var(--paper); padding:24px 16px; }
.auth-layout .auth-card { width:100%; max-width:424px; margin:auto; --el-card-padding:32px; }
.auth-layout.register-page .auth-card { max-width:500px; }
.auth-layout .club-brand { justify-content:center; margin-bottom:26px; font-size:23px; }
.auth-title { margin:0 0 20px; font-weight:600; font-size:18px; text-align:center; }
.auth-layout .el-form-item { margin-bottom:20px; }
.auth-layout .el-form-item.is-error { margin-bottom:26px; }
.auth-layout .el-form-item__error { position:static; line-height:1.5; }
.auth-layout .auth-submit { width:100%; }
.auth-switch { text-align:center; margin-top:20px; }
.auth-switch a { color:var(--el-color-primary); }
.auth-switch a:hover { text-decoration:underline; }
@media (max-width:500px) {
  .auth-layout { padding:12px; }
  .auth-layout .auth-card { --el-card-padding:22px; }
}
</style>
