import type { ThemeId } from '@/types/schema';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  tone: 'light' | 'dark';
  description: string;
  swatchColor: string;
  swatchBorder: string;
  preview: {
    base: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    char: string;
    loc: string;
    fs: string;
  };
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  {
    id: 'paper',
    label: '宣纸暖白',
    tone: 'light',
    description: '温润宣纸底色，日间长篇沉浸书写',
    swatchColor: '#FAF7F2',
    swatchBorder: '#D4C9B9',
    preview: {
      base: '#FAF7F2',
      surface: '#FFFFFF',
      text: '#2D2A27',
      muted: '#9A938A',
      border: '#E7DFD3',
      char: '#5B7FA1',
      loc: '#6A8E77',
      fs: '#C78748',
    },
  },
  {
    id: 'celadon',
    label: '青瓷护眼',
    tone: 'light',
    description: '汝窑淡青微绿，舒缓久写视觉疲劳',
    swatchColor: '#DCE8DD',
    swatchBorder: '#A7BFA9',
    preview: {
      base: '#EEF3EE',
      surface: '#F7FAF7',
      text: '#223028',
      muted: '#829689',
      border: '#D5E2D6',
      char: '#4B7496',
      loc: '#4D7E62',
      fs: '#BD7E3F',
    },
  },
  {
    id: 'parchment',
    label: '暮色羊皮',
    tone: 'light',
    description: '复古暖褐古卷，契合史诗与奇幻叙事',
    swatchColor: '#E8D8BC',
    swatchBorder: '#C9B596',
    preview: {
      base: '#F3EAD8',
      surface: '#FAF4E8',
      text: '#3A291F',
      muted: '#9C8370',
      border: '#DFD1B8',
      char: '#54728C',
      loc: '#5F8263',
      fs: '#B86E2D',
    },
  },
  {
    id: 'mist',
    label: '烟雨雾蓝',
    tone: 'light',
    description: '天青微岚冷调，清冽克制的推理悬疑感',
    swatchColor: '#E6EDF2',
    swatchBorder: '#BCCAD4',
    preview: {
      base: '#EDF2F6',
      surface: '#F7FAFC',
      text: '#222D36',
      muted: '#7E8E9B',
      border: '#D5DFE8',
      char: '#4A7296',
      loc: '#5A8577',
      fs: '#BF8045',
    },
  },
  {
    id: 'camellia',
    label: '枯茶绯雾',
    tone: 'light',
    description: '莫兰迪浅藕暖茶，柔润温和的散文诗意',
    swatchColor: '#F2E7E4',
    swatchBorder: '#D5BFB9',
    preview: {
      base: '#F6EEEB',
      surface: '#FCF8F6',
      text: '#362726',
      muted: '#9B8280',
      border: '#E6D6D1',
      char: '#5B7A96',
      loc: '#658672',
      fs: '#C27E47',
    },
  },
  {
    id: 'gruvbox-light',
    label: 'Gruvbox 暖纸',
    tone: 'light',
    description: '经典复古暖黄护眼色板，高辨识低蓝光日间书写',
    swatchColor: '#FBF1C7',
    swatchBorder: '#BDAE93',
    preview: {
      base: '#FBF1C7',
      surface: '#F9F5D7',
      text: '#3C3836',
      muted: '#928374',
      border: '#D5C4A1',
      char: '#076678',
      loc: '#79740E',
      fs: '#AF3A03',
    },
  },
  {
    id: 'ink',
    label: '墨韵炭黑',
    tone: 'dark',
    description: '松烟深墨暗调，静谧专注不刺眼',
    swatchColor: '#232327',
    swatchBorder: '#42424A',
    preview: {
      base: '#19191B',
      surface: '#212124',
      text: '#E8E4DC',
      muted: '#76736D',
      border: '#2F2F35',
      char: '#759BC0',
      loc: '#7EA88E',
      fs: '#DA9B5B',
    },
  },
  {
    id: 'pine',
    label: '松烟深黛',
    tone: 'dark',
    description: '深夜雾林黛青，低对比度沉浸夜写',
    swatchColor: '#1E2825',
    swatchBorder: '#3B4D47',
    preview: {
      base: '#161E1C',
      surface: '#1D2724',
      text: '#E0E8E2',
      muted: '#778A81',
      border: '#2C3B36',
      char: '#7AA0BE',
      loc: '#84B095',
      fs: '#D99E61',
    },
  },
  {
    id: 'obsidian',
    label: '玄玉暖夜',
    tone: 'dark',
    description: '暖褐暗炭低蓝光，柔和陪伴深夜长作',
    swatchColor: '#241F1C',
    swatchBorder: '#473D37',
    preview: {
      base: '#1C1815',
      surface: '#25201C',
      text: '#ECE2D6',
      muted: '#8E7D70',
      border: '#38302A',
      char: '#7C9BB5',
      loc: '#82A689',
      fs: '#DD9C59',
    },
  },
  {
    id: 'gruvbox-dark',
    label: 'Gruvbox 暗褐',
    tone: 'dark',
    description: '经典复古暖褐暗调，温润琥珀语义色护眼夜写',
    swatchColor: '#282828',
    swatchBorder: '#504945',
    preview: {
      base: '#282828',
      surface: '#32302F',
      text: '#EBDBB2',
      muted: '#928374',
      border: '#3C3836',
      char: '#83A598',
      loc: '#B8BB26',
      fs: '#FE8019',
    },
  },
] as const;

export function getThemeOption(id: ThemeId): ThemeOption {
  return (
    THEME_OPTIONS.find((opt) => opt.id === id) ?? THEME_OPTIONS[0]!
  );
}
