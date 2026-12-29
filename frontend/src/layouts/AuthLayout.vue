<script setup>
import { ref } from 'vue'
import { Back, Right } from '@element-plus/icons-vue'
import ClubBrand from '@/components/ClubBrand.vue'

const slides = [
  { photo: 'run', title: '跑出自己的节奏', category: '有氧训练', position: '68% 24%' },
  { photo: 'yoga', title: '在呼吸中找回平衡', category: '瑜伽塑形', position: '56% 18%' },
  { photo: 'boxing', title: '每一拳都更有力', category: '格斗搏击', position: '76% 30%' },
]
const active = ref(0)
function move(step) {
  active.value = (active.value + step + slides.length) % slides.length
}
</script>

<template>
  <main class="auth-layout">
    <section class="auth-visual" aria-label="训练主题" aria-roledescription="轮播图">
      <img class="auth-photo" :src="'/images/' + slides[active].photo + '.png'"
        :style="{ objectPosition: slides[active].position }" fetchpriority="high" alt="" />
      <div class="auth-brand">
        <ClubBrand />
        <span lang="en">YUE FITNESS</span>
      </div>
      <div class="auth-caption" aria-live="polite" aria-atomic="true">
        <span class="training-category">{{ slides[active].category }}</span>
        <p>{{ slides[active].title }}<i></i></p>
      </div>
      <div class="auth-controls">
        <div class="slide-position" aria-hidden="true">
          <span v-for="(_, index) in slides" :key="index" :class="{ current: active === index }"></span>
        </div>
        <button type="button" aria-label="上一张训练图" @click="move(-1)"><el-icon><Back /></el-icon></button>
        <button type="button" aria-label="下一张训练图" @click="move(1)"><el-icon><Right /></el-icon></button>
      </div>
    </section>
    <div class="auth-card">
      <slot />
    </div>
  </main>
</template>

<style>
.auth-layout {
  --accent: #68f5cc;
  --auth-ink: #132d2c;
  --el-border-radius-base: 10px;
  --el-color-primary: #007b70;
  display: grid;
  grid-template-columns: minmax(0, 54fr) minmax(440px, 46fr);
  min-height: 100dvh;
  background: #fff;
  color: var(--auth-ink);
}
.auth-visual {
  position: sticky;
  top: 0;
  height: 100dvh;
  padding: clamp(32px, 4vw, 80px);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  background: #0b2925;
  color: white;
  isolation: isolate;
}
.auth-photo, .auth-visual::before {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -2;
}
.auth-visual::before {
  content: '';
  z-index: -1;
  background: linear-gradient(145deg, #031a198c, transparent 36%),
    linear-gradient(0deg, #001817eb, #00181750 32%, transparent 58%);
}
.auth-brand {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: auto;
}
.auth-brand .club-brand { font-size: 23px; --el-color-primary: var(--accent); }
.auth-brand > span {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .18em;
  padding-left: 16px;
  border-left: 1px solid #ffffff80;
}
.training-category { display: flex; align-items: center; gap: 12px; font-size: 15px; letter-spacing: .16em; }
.training-category::before { content: ''; width: 32px; height: 3px; background: var(--accent); }
.auth-caption p {
  font-size: clamp(36px, 4vw, 76px);
  font-weight: 750;
  line-height: 1.24;
  margin: 16px 0 clamp(26px, 5vh, 68px);
}
.auth-caption i {
  display: inline-block;
  width: .18em;
  height: .18em;
  border-radius: 50%;
  background: var(--accent);
  margin-left: .13em;
}
.auth-controls, .slide-position { display: flex; gap: 12px; align-items: center; }
.slide-position { margin-right: auto; gap: 7px; }
.slide-position span { height: 4px; width: 22px; background: #ffffff66; border-radius: 2px; }
.slide-position .current { background: var(--accent); width: 48px; }
.auth-controls button {
  width: 44px;
  height: 44px;
  border: 1px solid #ffffff80;
  border-radius: 50%;
  background: #0b25252e;
  color: white;
  font-size: 20px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.auth-controls button:hover { background: #ffffff30; }
.auth-layout :is(button, a):focus-visible { outline: 3px solid #20cba7; outline-offset: 3px; }
.auth-card {
  position: relative;
  min-width: 0;
  display: grid;
  align-items: center;
  justify-items: center;
  padding: 48px clamp(34px, 5vw, 84px);
}
.auth-card > section { width: 100%; max-width: 420px; min-width: 0; }
.register-page .register-card { max-width: 468px; }
.auth-title { margin: 0 0 26px; font-weight: 700; font-size: 30px; }
.auth-layout .el-form-item { margin-bottom: 20px; }
.auth-layout .el-form-item__label { font-weight: 600; color: var(--auth-ink); }
.auth-layout .el-form-item__error { position: static; line-height: 1.5; }
.auth-layout .el-input__wrapper { min-height: 46px; background: #fafcfc; }
.auth-layout .el-input__wrapper.is-focus { background: white; box-shadow: 0 0 0 1.5px var(--el-color-primary) inset, 0 0 0 4px #07847d12; }
.auth-layout .el-input__inner { font-size: 15px; --el-input-placeholder-color: #7a878e; }
.auth-layout .auth-submit {
  width: 100%;
  height: 52px;
  font-size: 17px;
  font-weight: 600;
  --el-button-hover-bg-color: #00685f;
  --el-button-hover-border-color: #00685f;
}
.auth-switch { text-align: center; margin-top: 26px; color: #606f76; }
.auth-switch a { color: var(--el-color-primary); font-weight: 600; padding: 10px 4px; }
.auth-switch a:hover { text-decoration: underline; }
@media (max-width: 800px) {
  .auth-layout { display: flex; flex-direction: column; }
  .auth-visual {
    position: relative;
    height: clamp(156px, 28svh, 270px);
    padding: 20px 6vw 26px;
  }
  .auth-visual::before { background: linear-gradient(90deg, #001817db, #00181740 58%, transparent); }
  .auth-brand .club-brand { font-size: 18px; gap: 6px; }
  .auth-brand > span, .training-category, .slide-position { display: none; }
  .auth-caption p { font-size: clamp(22px, 5.8vw, 32px); margin: 0 0 8px; }
  .auth-controls { position: absolute; right: 5vw; bottom: 24px; gap: 4px; }
  .auth-controls button { background: #00181766; }
  .auth-card {
    flex: 1;
    align-items: start;
    margin-top: -16px;
    border-radius: 18px 18px 0 0;
    background: white;
    padding: 26px 6vw 32px;
  }
  .auth-title { font-size: 26px; margin-bottom: 18px; }
  .auth-layout .el-input__inner { font-size: 16px; }
}
@media (max-width: 360px) {
  .auth-caption p { font-size: 19px; }
}
</style>
