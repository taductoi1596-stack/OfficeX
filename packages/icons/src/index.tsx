import React from 'react';
import { 
  FileText, 
  Table, 
  Presentation, 
  Settings, 
  Bold, 
  Italic, 
  Underline, 
  AlignLeft, 
  AlignCenter, 
  AlignRight, 
  AlignJustify,
  AlignJustify as IconAlignDistributed,
  Save,
  FolderOpen,
  Printer,
  Undo,
  Redo,
  LayoutDashboard,
  Plus,
  Check,
  Bot,
  User,
  Send,
  Clipboard,
  ClipboardPaste,
  Scissors,
  Copy,
  Strikethrough,
  Subscript,
  Superscript,
  Highlighter,
  Palette,
  CaseSensitive,
  List,
  ListOrdered,
  ListTree,
  IndentIncrease,
  IndentDecrease,
  WrapText,
  Rows3,
  PaintBucket,
  SortAsc,
  Search,
  Replace,
  MousePointer2,
  Layers,
  Sparkles,
  Mic,
  Languages,
  Wand2,
  ChevronDown,
  Type,
  Minus,
  Hash,
  MoreHorizontal,
  ZoomIn,
  ZoomOut,
  Pilcrow,
  Download,
  Upload,
  Star,
  Pin,
  Trash,
  Edit3,
  FileSpreadsheet,
  Zap,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TALOS_LOGO_URI } from './talosLogoData';

interface TalosAppIconProps extends React.HTMLAttributes<HTMLSpanElement> {
  size?: number;
  color?: string;
}

function TalosSample9Icon({
  size = 20,
  pill,
  c1,
  c2,
  bg,
  pillBg,
  pillText = '#ffffff',
  isHub = false,
  className = '',
  style,
  ...rest
}: TalosAppIconProps & {
  pill: string;
  c1: string;
  c2: string;
  bg: string;
  pillBg?: string;
  pillText?: string;
  isHub?: boolean;
}) {
  const uid = pill.replace(/[^A-Z0-9]/gi, '');
  const gradId = `tl9_${uid}`;
  const pct = isHub ? 77 : 70;
  const topPct = isHub ? 7.5 : 8.5;
  const leftPct = (100 - pct) / 2;

  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
        verticalAlign: 'middle',
        ...style,
      }}
      {...rest}
    >
      <span
        style={{
          position: 'absolute',
          inset: '4%',
          borderRadius: '50%',
          background: bg,
        }}
      />
      <img
        src={TALOS_LOGO_URI}
        alt={pill}
        style={{
          position: 'absolute',
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${pct}%`,
          height: `${pct}%`,
          borderRadius: '50%',
          objectFit: 'cover',
          pointerEvents: 'none',
        }}
      />
      <svg
        viewBox="0 0 120 120"
        style={{ position: 'relative', width: '100%', height: '100%', display: 'block' }}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="54" fill="none" stroke={`url(#${gradId})`} strokeWidth="5.5" />
        <rect
          x="20"
          y="84"
          width="80"
          height="24"
          rx="12"
          fill={pillBg || `url(#${gradId})`}
          stroke={isHub ? `url(#${gradId})` : '#07111a'}
          strokeWidth="2.5"
        />
        <text
          x="60"
          y="101"
          textAnchor="middle"
          fontFamily="Segoe UI, Arial, sans-serif"
          fontWeight="900"
          fontSize={isHub ? 13 : 12.5}
          letterSpacing="0.8"
          fill={pillText}
        >
          {pill}
        </text>
      </svg>
    </span>
  );
}

export const IconWord = (props: TalosAppIconProps) => (
  <TalosSample9Icon pill="WORD" c1="#60a5fa" c2="#1d4ed8" bg="#071024" {...props} />
);
export const IconExcel = (props: TalosAppIconProps) => (
  <TalosSample9Icon pill="EXCEL" c1="#34d399" c2="#047857" bg="#061813" {...props} />
);
export const IconPowerpoint = (props: TalosAppIconProps) => (
  <TalosSample9Icon pill="PPT" c1="#fbbf24" c2="#dc2626" bg="#1b0d07" {...props} />
);
export const IconLauncher = (props: TalosAppIconProps) => (
  <TalosSample9Icon
    pill="OFFICE"
    c1="#38bdf8"
    c2="#10b981"
    bg="#07111a"
    pillBg="#07111a"
    pillText="#38bdf8"
    isHub
    {...props}
  />
);
export const IconTalosAI = (props: TalosAppIconProps) => (
  <TalosSample9Icon pill="AI ✦" c1="#38bdf8" c2="#8b5cf6" bg="#120a21" {...props} />
);

export {
  Settings as IconSettings,
  Bold as IconBold,
  Italic as IconItalic,
  Underline as IconUnderline,
  AlignLeft as IconAlignLeft,
  AlignCenter as IconAlignCenter,
  AlignRight as IconAlignRight,
  AlignJustify as IconAlignJustify,
  IconAlignDistributed,
  Save as IconSave,
  FolderOpen as IconFolderOpen,
  Printer as IconPrinter,
  Undo as IconUndo,
  Redo as IconRedo,
  FileText as IconFileText,
  Plus as IconPlus,
  Bot as IconBot,
  User as IconUser,
  Send as IconSend,
  Clipboard as IconClipboard,
  ClipboardPaste as IconPaste,
  Scissors as IconCut,
  Copy as IconCopy,
  Strikethrough as IconStrikethrough,
  Subscript as IconSubscript,
  Superscript as IconSuperscript,
  Highlighter as IconHighlight,
  Palette as IconFontColor,
  CaseSensitive as IconChangeCase,
  List as IconBullets,
  ListOrdered as IconNumbering,
  ListTree as IconMultiLevel,
  IndentIncrease as IconIndentIncrease,
  IndentDecrease as IconIndentDecrease,
  WrapText as IconLineSpacing,
  Rows3 as IconBorders,
  PaintBucket as IconShading,
  SortAsc as IconSort,
  Search as IconFind,
  Replace as IconReplace,
  MousePointer2 as IconSelectAll,
  Layers as IconSelectionPane,
  Sparkles as IconAI,
  Sparkles as IconSparkles,
  Mic as IconDictate,
  Languages as IconTranslate,
  Wand2 as IconRewrite,
  ChevronDown as IconChevronDown,
  Type as IconFontName,
  Minus as IconDecreaseFont,
  Hash as IconFormatPainter,
  MoreHorizontal as IconMore,
  ZoomIn as IconGrowFont,
  ZoomOut as IconShrinkFont,
  Pilcrow as IconShowMarks,
  Download as IconDownload,
  Upload as IconUpload,
  Search as IconSearch,
  Star as IconStar,
  Pin as IconPin,
  Trash as IconTrash,
  Edit3 as IconEdit3,
  FileSpreadsheet as IconFileSpreadsheet,
  Zap as IconZap,
  Table as IconTable,
  Volume2 as IconReadAloud,
  VolumeX as IconMute,
  Check as IconCheck,
};
