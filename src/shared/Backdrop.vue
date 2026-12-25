<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { assetUrl, markAssetFailed } from '@/assets-registry'
import ProceduralStage from './ProceduralStage.vue'

/**
 * 場景背景：優先使用 Gemini 素材（manifest 的 bg.Sxx），沒有或載入失敗時改用程式繪製舞台。
 * scrim：在文字區域加暗色漸層以確保 3–5 公尺可讀。
 */
const props = defineProps<{ sceneKey: string; variant?: 'aurora' | 'stage' | 'theater' | 'studio' | 'night'; scrim?: 'left' | 'center' | 'bottom' | 'none'; dim?: number; drift?: boolean }>()
const url = ref<string | null>(assetUrl(props.sceneKey))
watch(
  () => props.sceneKey,
  (k) => (url.value = assetUrl(k)),
)
function onError() {
  markAssetFailed(props.sceneKey)
  url.value = null
}
const scrimStyle = computed(() => {
  switch (props.scrim) {
    case 'left':
      return 'linear-gradient(90deg, rgba(3,6,16,.88) 0%, rgba(3,6,16,.7) 32%, rgba(3,6,16,0) 58%)'
    case 'center':
      return 'radial-gradient(ellipse at 50% 52%, rgba(3,6,16,.55) 0%, rgba(3,6,16,.25) 55%, rgba(3,6,16,.1) 100%)'
    case 'bottom':
      return 'linear-gradient(0deg, rgba(3,6,16,.8) 0%, rgba(3,6,16,0) 45%)'
    default:
      return 'none'
  }
})
</script>

<template>
  <div class="backdrop">
    <img v-if="url" :src="url" :class="{ drift }" alt="" draggable="false" @error="onError" />
    <ProceduralStage v-else :variant="variant ?? 'stage'" />
    <div class="scrim" :style="{ background: scrimStyle }" />
    <div v-if="dim" class="dim" :style="{ opacity: dim }" />
  </div>
</template>

<style scoped>
.backdrop { position: absolute; inset: 0; overflow: hidden; }
img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
img.drift { animation: drift 40s ease-in-out infinite alternate; }
@keyframes drift { from { transform: scale(1.0) translate(0, 0); } to { transform: scale(1.05) translate(-12px, -6px); } }
.scrim, .dim { position: absolute; inset: 0; pointer-events: none; }
.dim { background: #000; transition: opacity 1.2s ease; }
</style>
