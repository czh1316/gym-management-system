<script setup>
// Adapted from TailAdmin Vue AuthLayout (MIT, public/licenses/tailadmin.txt).
import ClubBrand from '@/components/ClubBrand.vue'
</script>

<template>
  <main class="auth-layout">
    <div class="auth-art">
      <ClubBrand />
      <div class="auth-caption">
        <div class="auth-kicker"><i></i> YUE FITNESS CLUB</div>
        <div>每一次训练，<br /><em>都值得记录。</em></div>
      </div>
    </div>
    <div class="auth-content">
      <slot />
      <footer>© {{ new Date().getFullYear() }} 跃动健身 · 健身房管理系统</footer>
    </div>
  </main>
</template>

<style>
.auth-layout { display:grid; grid-template-columns:52% 1fr; min-height:100dvh; background:white; }
.auth-art {
  background:linear-gradient(180deg,#08141164,transparent 26%,transparent 46%,#05100fe8),
    url('/training.png') 53% 33% / cover no-repeat #14201f;
  color:#fff; padding:clamp(32px,4.3vw,76px);
  display:flex; flex-direction:column; justify-content:space-between;
}
.auth-caption { font-size:clamp(38px,4.2vw,80px); font-weight:900; line-height:1.22; letter-spacing:-.03em; }
.auth-caption em { color:var(--volt); font-style:normal; }
.auth-kicker { font:700 12px/1.4 Arial,sans-serif; display:flex; align-items:center; gap:15px; margin-bottom:21px; letter-spacing:.2em; }
.auth-kicker i { background:var(--volt); width:34px; height:3px; transform:skew(-32deg); }
.auth-content { display:flex; flex-direction:column; align-items:center; justify-content:center; padding:66px 8% 80px; position:relative; }
.auth-content footer { text-align:center; position:absolute; bottom:28px; font-size:12px; color:#697674; }
.auth-content .auth-card { width:100%; max-width:402px; color:var(--ink); }
.auth-content .auth-title { margin:0; font-weight:800; font-size:34px; letter-spacing:-.04em; line-height:1.35; }
.auth-content .auth-subtitle { margin:9px 0 29px; font-size:15px; color:var(--muted); line-height:1.6; }
.auth-content .el-form-item__label { font-size:14px; font-weight:600; color:#273631; }
.auth-content .el-form-item { margin-bottom:21px; }
.auth-content .el-input__wrapper { min-height:48px; padding-inline:15px; border-radius:10px; }
.auth-content .auth-submit.el-button { width:100%; height:50px; font-size:16px; border-radius:10px; font-weight:650; background:var(--night); border-color:var(--night); color:white; }
.auth-content .auth-submit.el-button:hover { background:#225346; }
.auth-submit .app-icon { margin-left:14px; color:var(--volt); }
.auth-error { color:#ba2929; line-height:1.5; margin:0 0 14px; }
.auth-switch { text-align:center; margin-top:23px; color:var(--muted); }
.auth-switch a { color:var(--green); margin-left:6px; font-weight:700; }
.auth-switch a:hover { text-decoration:underline; }
.auth-content .register-card { max-width:460px; }
.auth-content .register-form .el-form-item { margin-bottom:19px; }
.auth-content .register-form .el-input__wrapper { min-height:44px; }
.auth-content .register-form .el-form-item.is-error { margin-bottom:28px; }
.auth-content .register-note { color:var(--muted); margin:14px 0 0; text-align:center; font-size:12px; line-height:1.6; }
.auth-content .register-card .auth-subtitle { margin-bottom:22px; }
@media (max-width: 850px) {
  .auth-layout { display:flex; flex-direction:column; }
  .auth-art { background-position:50% 19%; padding:28px; min-height:clamp(138px,23vh,220px); background-image:linear-gradient(95deg,#091713bd,transparent 90%),url('/training.png'); }
  .auth-caption { display:none; }
  .auth-content { flex:1; padding:36px 24px 73px; justify-content:flex-start; }
  .auth-content .auth-title { font-size:28px; }
  .auth-content .auth-subtitle { margin-bottom:23px; }
  .auth-content .register-form .el-form-item { margin-bottom:20px; }
}
@media (max-height:750px) and (min-width:851px) {
  .auth-content { padding-block:34px 65px; }
  .auth-content footer { bottom:18px; }
}
</style>
