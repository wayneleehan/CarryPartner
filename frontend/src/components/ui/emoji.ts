// 集中式 emoji 註冊表（redesign-v2 §8.3）。一律具名靜態 import，讓 bundler 只打包這幾枚；
// 禁止以動態字串組 icon 名稱。使用端只傳語意名（<Emoji name="explainer" />）。
import type { Component } from 'vue'
import IcAlarmClock from '~icons/fluent-emoji-flat/alarm-clock'
import IcArtistPalette from '~icons/fluent-emoji-flat/artist-palette'
import IcBasketball from '~icons/fluent-emoji-flat/basketball'
import IcBooks from '~icons/fluent-emoji-flat/books'
import IcCalendar from '~icons/fluent-emoji-flat/calendar'
import IcFaceWithMonocle from '~icons/fluent-emoji-flat/face-with-monocle'
import IcGlobe from '~icons/fluent-emoji-flat/globe-showing-asia-australia'
import IcGrinning from '~icons/fluent-emoji-flat/grinning-face-with-smiling-eyes'
import IcHandshake from '~icons/fluent-emoji-flat/handshake'
import IcHeartHands from '~icons/fluent-emoji-flat/heart-hands'
import IcHighVoltage from '~icons/fluent-emoji-flat/high-voltage'
import IcHourglass from '~icons/fluent-emoji-flat/hourglass-not-done'
import IcLaptop from '~icons/fluent-emoji-flat/laptop'
import IcLightBulb from '~icons/fluent-emoji-flat/light-bulb'
import IcMagnifier from '~icons/fluent-emoji-flat/magnifying-glass-tilted-left'
import IcMicrophone from '~icons/fluent-emoji-flat/microphone'
import IcPartyPopper from '~icons/fluent-emoji-flat/party-popper'
import IcRocket from '~icons/fluent-emoji-flat/rocket'
import IcSeedling from '~icons/fluent-emoji-flat/seedling'
import IcSparkles from '~icons/fluent-emoji-flat/sparkles'
import IcSparklingHeart from '~icons/fluent-emoji-flat/sparkling-heart'
import IcSpeechBalloon from '~icons/fluent-emoji-flat/speech-balloon'
import IcTriangularFlag from '~icons/fluent-emoji-flat/triangular-flag'
import IcWavingHand from '~icons/fluent-emoji-flat/waving-hand'

export const EMOJI_REGISTRY = {
  // Badge（BadgeType）
  explainer: IcLightBulb,
  reliable: IcAlarmClock,
  efficient: IcHighVoltage,
  communicator: IcSpeechBalloon,
  presenter: IcMicrophone,
  humorous: IcGrinning,
  helpful: IcHeartHands,
  meticulous: IcMagnifier,
  leader: IcTriangularFlag,
  creative: IcSparkles,
  // 主題／社群分類（ExploreTopic ＋ sport）
  course: IcBooks,
  language: IcGlobe,
  skill: IcLaptop,
  interest: IcArtistPalette,
  project: IcRocket,
  sport: IcBasketball,
  // 空狀態
  'match-done': IcPartyPopper,
  'no-invitations': IcWavingHand,
  'no-messages': IcSpeechBalloon,
  'no-results': IcFaceWithMonocle,
  'no-community': IcSeedling,
  'no-events': IcCalendar,
  'load-failed': IcHourglass,
  // 回饋與標記
  mutual: IcHandshake,
  'invite-sent': IcSparklingHeart,
  partner: IcPartyPopper,
  new: IcSeedling,
  // Landing 點綴
  wave: IcWavingHand,
} satisfies Record<string, Component>

export type EmojiName = keyof typeof EMOJI_REGISTRY

export function resolveEmoji(name: string): Component | undefined {
  return Object.prototype.hasOwnProperty.call(EMOJI_REGISTRY, name)
    ? EMOJI_REGISTRY[name as EmojiName]
    : undefined
}
