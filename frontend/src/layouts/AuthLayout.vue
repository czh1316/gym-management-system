<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Back, CaretRight, Right } from '@element-plus/icons-vue'
import ClubBrand from '@/components/ClubBrand.vue'

const props = defineProps({ autoplay: Boolean, expandOnHover: Boolean })
const interval = 4500
const slides = [
  { photo: 'run', title: '跑出自己的节奏', category: '有氧训练', position: '68% 24%' },
  { photo: 'yoga', title: '在呼吸中找回平衡', category: '瑜伽塑形', position: '56% 18%' },
  { photo: 'boxing', title: '每一拳都更有力', category: '格斗搏击', position: '76% 30%' },
  { photo: 'strength', title: '稳住每一次深蹲', category: '力量训练', position: '63% 12%' },
  { photo: 'cycling', title: '跟着节拍向前骑', category: '动感单车', position: '82% 18%' },
]
const carousel = ref(null)
const active = ref(0)
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const paused = ref(!props.autoplay || motion.matches)
const hidden = ref(document.hidden)
const pointer = ref(null)
const offset = ref(0)
const playing = computed(() => !paused.value && !hidden.value && !pointer.value)
const previewMode = window.matchMedia('(min-width: 801px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
const expanded = ref(false)
let dismissed = false

function leavePreview() {
  expanded.value = false
  dismissed = false
}
function dismissPreview() {
  if (!expanded.value) return
  expanded.value = false
  dismissed = true
}
function handleEscape(event) {
  if (event.key === 'Escape') dismissPreview()
}
function visibilityChanged() {
  hidden.value = document.hidden
  if (hidden.value) {
    cancelDrag()
    leavePreview()
  }
}
function motionChanged() {
  if (motion.matches) paused.value = true
}
onMounted(() => {
  document.addEventListener('visibilitychange', visibilityChanged)
  motion.addEventListener('change', motionChanged)
  previewMode.addEventListener('change', leavePreview)
  window.addEventListener('keydown', handleEscape)
  window.addEventListener('blur', leavePreview)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibilityChanged)
  motion.removeEventListener('change', motionChanged)
  previewMode.removeEventListener('change', leavePreview)
  window.removeEventListener('keydown', handleEscape)
  window.removeEventListener('blur', leavePreview)
})

function startDrag(event) {
  if (!event.isPrimary || event.button !== 0 || event.target.closest('button')) return
  event.currentTarget.setPointerCapture(event.pointerId)
  pointer.value = { id: event.pointerId, x: event.clientX, y: event.clientY, width: event.currentTarget.clientWidth }
}
// 避免横向滑动后的惯性滚动吞掉下一次点击，保留上下滚动和双指缩放。
function preventHorizontalFling(event) {
  if (!event.cancelable || !pointer.value || event.touches.length !== 1) return
  const { clientX, clientY } = event.touches[0]
  if (Math.abs(clientX - pointer.value.x) > Math.abs(clientY - pointer.value.y)) event.preventDefault()
}
function movePointer(event) {
  if (!pointer.value) {
    // 由实际移动触发，避免打开页面时停在图片上的光标直接盖住登录框。
    if (props.expandOnHover && previewMode.matches && event.pointerType === 'mouse' &&
        !event.buttons && !dismissed && !event.target.closest('button')) expanded.value = true
    return
  }
  if (event.pointerId !== pointer.value?.id || motion.matches) return
  const { x, width } = pointer.value
  offset.value = Math.max(-width, Math.min(width, event.clientX - x))
}
function cancelDrag() {
  pointer.value = null
  offset.value = 0
}
function finishDrag(event) {
  if (event.pointerId !== pointer.value?.id) return
  const distance = event.clientX - pointer.value.x
  if (Math.abs(distance) >= Math.min(68, pointer.value.width * .12)) {
    if (distance < 0) carousel.value.next()
    else carousel.value.prev()
  }
  cancelDrag()
}
</script>

<template>
  <main class="auth-layout">
    <section class="auth-visual" aria-label="训练主题" aria-roledescription="轮播图"
      :data-slide="active" :class="{ dragging: pointer, 'is-expanded': expanded }"
      :style="{ '--drag': offset + 'px', '--interval': interval + 'ms' }"
      @pointerdown="startDrag" @pointermove="movePointer" @pointerup="finishDrag" @pointerleave="leavePreview"
      @pointercancel="cancelDrag" @lostpointercapture="cancelDrag" @touchmove="preventHorizontalFling"
      @keydown.left.prevent="carousel.prev()" @keydown.right.prevent="carousel.next()">
      <el-carousel ref="carousel" class="auth-gallery" height="100%" arrow="never" indicator-position="none"
        :interval="interval" :autoplay="playing" :pause-on-hover="false" @change="active = $event">
        <el-carousel-item v-for="(slide, index) in slides" :key="slide.photo" aria-hidden="true">
          <img class="auth-photo" :class="{ 'is-current': index === active }" :src="'/images/' + slide.photo + '.png'"
            :style="{ objectPosition: slide.position }" :fetchpriority="index === 0 ? 'high' : 'low'"
            draggable="false" alt="" />
        </el-carousel-item>
      </el-carousel>
      <div class="auth-brand">
        <ClubBrand />
        <span lang="en">YUE FITNESS</span>
      </div>
      <span v-if="expandOnHover" class="preview-hint" aria-hidden="true">
        移至右侧或按 <kbd>Esc</kbd> 返回登录
      </span>
      <div class="auth-caption" :aria-live="playing ? 'off' : 'polite'" aria-atomic="true">
        <div :key="active" class="slide-copy">
          <span class="training-category">{{ slides[active].category }}</span>
          <p>{{ slides[active].title }}<i></i></p>
        </div>
      </div>
      <div class="auth-controls">
        <div class="slide-position" :style="{ '--slide': active, '--count': slides.length }" role="group" aria-label="选择训练图">
          <button v-for="(slide, index) in slides" :key="slide.photo" type="button"
            :aria-label="'第 ' + (index + 1) + ' 张，' + slide.category" :aria-current="index === active"
            @click="index !== active && carousel.setActiveItem(index)" />
          <span class="slide-thumb" aria-hidden="true">
            <span v-if="playing" :key="active" class="slide-progress"></span>
          </span>
        </div>
        <button v-if="autoplay" class="slide-button slide-toggle" type="button"
          :aria-label="paused ? '播放轮播' : '暂停轮播'" @click="paused = !paused">
          <el-icon v-if="paused"><CaretRight /></el-icon>
          <span v-else class="pause-icon" aria-hidden="true"></span>
        </button>
        <button class="slide-button" type="button" aria-label="上一张训练图" @click="carousel.prev()"><el-icon><Back /></el-icon></button>
        <button class="slide-button" type="button" aria-label="下一张训练图" @click="carousel.next()"><el-icon><Right /></el-icon></button>
      </div>
    </section>
    <div class="auth-card" @focusin="dismissPreview" @keydown="dismissPreview">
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
  --slide-motion: .6s cubic-bezier(.22, .7, .25, 1);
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
  touch-action: pan-y pinch-zoom;
  user-select: none;
  cursor: grab;
}
.auth-visual.dragging { cursor: grabbing; }
.preview-hint { display: none; }
.auth-visual .auth-gallery, .auth-visual::before {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: -2;
}
.auth-photo { display: block; width: 100%; height: 100%; object-fit: cover; }
.auth-gallery .el-carousel__container {
  transform: translate3d(var(--drag), 0, 0);
  transition: transform var(--slide-motion);
}
.dragging .auth-gallery .el-carousel__container { transition: none; }
.auth-gallery .el-carousel__item.is-animating { transition: transform var(--slide-motion); }
.auth-visual::before {
  content: '';
  z-index: -1;
  background: linear-gradient(145deg, #031a198c, transparent 36%),
    linear-gradient(0deg, #001817eb, #00181750 32%, transparent 58%);
}
@media (min-width: 801px) {
  .login-page.auth-layout {
    --preview-motion: .48s cubic-bezier(.22, .7, .25, 1);
    container-type: inline-size;
    overflow-x: clip;
  }
  .login-page .auth-visual { z-index: 1; }
  /* 用固定的左栏判断鼠标进出，图片边缘和登录面板同步滑动。 */
  .login-page .auth-gallery, .login-page .auth-visual::before {
    pointer-events: none;
    transition: width var(--preview-motion);
  }
  .login-page .auth-card { transition: transform var(--preview-motion); }
  .login-page .is-expanded .auth-gallery, .login-page .auth-visual.is-expanded::before,
  .login-page .is-expanded + .auth-card {
    transition-duration: .66s;
    transition-delay: .15s;
  }
  .login-page .is-expanded .auth-gallery, .login-page .auth-visual.is-expanded::before {
    width: 100cqw;
  }
  .login-page .is-expanded + .auth-card { transform: translateX(100%); }
  .preview-hint {
    position: absolute;
    right: calc(100% - 100cqw + clamp(32px, 4vw, 80px));
    bottom: clamp(32px, 4vw, 80px);
    height: 44px;
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: none;
    opacity: 0;
    transform: translateX(-16px);
    transition: opacity .12s, transform .2s;
  }
  .preview-hint kbd {
    border: 1px solid #ffffff80;
    border-radius: 5px;
    padding: 2px 7px;
    font: inherit;
  }
  .is-expanded .preview-hint {
    transform: none;
    opacity: 1;
    transition: opacity .25s .58s, transform .3s .58s;
  }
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
.slide-copy { animation: slide-copy-in .48s ease-out; }
@keyframes slide-copy-in {
  from { opacity: 0; transform: translateY(10px); }
}
.auth-controls, .slide-position { display: flex; gap: 12px; align-items: center; }
.slide-position {
  flex: 0 1 calc(52px * var(--count));
  min-width: 0;
  position: relative;
  margin-right: auto;
  gap: 0;
}
.slide-position button {
  padding: 0 3px;
  flex: 1;
  height: 44px;
  cursor: pointer;
  background: none;
  border: none;
}
.slide-position button::before, .slide-thumb {
  content: '';
  display: block;
  height: 4px;
  border-radius: 4px;
  background: #ffffff55;
}
.slide-position button:hover::before { background: #ffffffaa; }
.slide-thumb {
  position: absolute;
  left: 3px;
  width: calc(100% / var(--count) - 6px);
  background: var(--accent);
  transform: translateX(calc((100% + 6px) * var(--slide)));
  transition: transform var(--slide-motion);
  overflow: hidden;
  pointer-events: none;
}
.slide-thumb:has(.slide-progress) { background: #14bba4; }
.slide-progress {
  display: block;
  height: 100%;
  background: var(--accent);
  transform-origin: left;
  animation: slide-fill var(--interval) linear;
}
@keyframes slide-fill {
  from { transform: scaleX(0); }
  to { transform: scaleX(1); }
}
.slide-button {
  flex-shrink: 0;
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
.pause-icon { width: 10px; height: 13px; border-inline: 3px solid currentColor; }
.slide-button:hover { background: #ffffff30; }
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
    --visual-height: clamp(156px, 28svh, 270px);
    height: var(--visual-height);
    padding: 20px 6vw 26px;
  }
  .auth-visual::before { background: linear-gradient(90deg, #001817db, #00181740 58%, transparent); }
  .auth-brand .club-brand { font-size: 18px; gap: 6px; }
  .auth-brand > span, .training-category { display: none; }
  .auth-caption p { font-size: clamp(22px, 5.8vw, 32px); margin: 0 0 38px; }
  .auth-controls { position: absolute; left: 6vw; right: 5vw; bottom: 20px; gap: 4px; }
  .slide-position { flex-basis: calc(44px * var(--count)); margin-left: -3px; }
  .slide-button { background: #00181766; }
  .slide-toggle { position: absolute; right: 0; bottom: calc(var(--visual-height) - 78px); }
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
@media (prefers-reduced-motion: reduce) {
  .login-page .auth-gallery, .login-page .auth-visual::before, .login-page .auth-card,
  .auth-visual .auth-gallery .el-carousel__item, .auth-gallery .el-carousel__container, .slide-thumb {
    transition: none;
  }
  .slide-copy, .slide-progress { animation: none; }
}
</style>
