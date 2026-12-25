<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'
import type { PublicState } from '@/core/publicView'
import Backdrop from '@/shared/Backdrop.vue'
import { usePresenter } from '../ctx'
import { EVENT_DATA } from '@/core/runtime'

/** S09 閉幕。合照模式：停止雪花與粒子，只保留標題與日期，避免拍照時畫面變動。 */
const props = defineProps<{ pub: PublicState }>()
const { fx } = usePresenter()
function applySnow() {
  if (props.pub.photoMode) fx.value?.clear()
  else fx.value?.setSnow(16)
}
onMounted(applySnow)
watch(() => props.pub.photoMode, applySnow)
onBeforeUnmount(() => fx.value?.clear())
</script>
<template>
  <div :class="['scene', { photo: pub.photoMode }]">
    <Backdrop scene-key="bg.S09" variant="aurora" scrim="center" :drift="!pub.photoMode" />
    <div v-if="!pub.photoMode" class="layer obj"><i class="stage-glow" /></div>
    <div class="layer ui">
      <div class="mid">
        <div v-if="!pub.photoMode" class="en gold year">MERRY CHRISTMAS &amp; HAPPY NEW YEAR</div>
        <h1 :class="['gold', { shimmer: !pub.photoMode }]">留住歡樂聖誕時光</h1>
        <i class="rule" />
        <p class="shadow-text">{{ pub.photoMode ? '2026.12.24' : `謝謝大家・${EVENT_DATA.config.company} 2026.12.24` }}</p>
      </div>
    </div>
  </div>
</template>
<style scoped>
.mid { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; transition: transform .8s; }
.photo .mid { justify-content: flex-start; padding-top: 70px; }
.year { font-size: 40px; letter-spacing: .2em; }
.mid > * { animation: rise 1.4s ease-out both; }
.mid > :nth-child(2) { animation-delay: .2s; }
.mid > :nth-child(n + 3) { animation-delay: .45s; }
.photo .mid > * { animation: none; }
@keyframes rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
.rule { display: block; width: 600px; height: 2px; margin: 4px 0 18px; background: linear-gradient(90deg, transparent, #d4af37 30%, #fff3b8 50%, #d4af37 70%, transparent); }
.stage-glow { position: absolute; left: 460px; top: 760px; width: 1000px; height: 300px; border-radius: 50%; mix-blend-mode: screen; pointer-events: none;
  background: radial-gradient(ellipse, rgba(255, 214, 140, .22), rgba(255, 214, 140, 0) 65%); animation: breathe 6s ease-in-out infinite alternate; }
@keyframes breathe { from { opacity: .55; } to { opacity: 1; } }
h1 { margin: 10px 0; font-size: 140px; font-weight: 900; letter-spacing: .08em; }
p { font-size: 48px; color: #fff8e7; font-weight: 700; margin: 0; }
</style>
