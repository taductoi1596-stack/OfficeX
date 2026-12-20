import React, { useState, useEffect, createContext, useContext, useCallback } from 'react';
import { 
  Settings as SettingsIcon, Palette, User, Info, Sun, Moon, Monitor, 
  Bell, Shield, Cpu, Check, ChevronRight, LogIn, LogOut, Mail, Lock, 
  UserPlus, KeyRound, AlertCircle, RefreshCw, Sparkles, UserCheck, ShieldCheck, Copy, Crown, Download, ArrowUpCircle 
} from 'lucide-react';
import { IconLauncher } from '@officex/icons';

// ─── Translations ─────────────────────────────────────────────────────────────
type Lang = 'en' | 'vi' | 'zh' | 'ja' | 'ko' | 'fr' | 'de' | 'es';

const TRANSLATIONS: Record<Lang, Record<string, string>> = {
  en: {
    settings: 'Settings', general: 'General', appearance: 'Appearance',
    account: 'Account', notifications: 'Notifications', privacy: 'Privacy',
    about: 'About', save: 'Save Changes', saved: 'Saved!',
    language: 'Language', language_desc: 'Select your preferred language.',
    autoSave: 'Auto Save', autoSave_desc: 'Automatically save documents.',
    autoSave_interval: 'Auto Save Interval', autoSave_interval_desc: 'How often to auto-save.',
    spellCheck: 'Spell Check', spellCheck_desc: 'Highlight spelling errors.',
    diagnostic: 'Diagnostic Tools', diagnostic_desc: 'Diagnostic utilities for platform integration testing.',
    simulate_crash: 'Simulate Crash', test_notif: 'Test Notification',
    test_dialog: 'Test Dialog', test_clipboard: 'Test Clipboard',
    theme: 'Theme', light: 'Light', dark: 'Dark', system: 'System',
    accent: 'Accent Color', compact: 'Compact Mode', compact_desc: 'Reduce spacing.',
    animations: 'Animations', animations_desc: 'Enable smooth transitions.',
    font_size: 'Font Size', small: 'Small (13px)', medium: 'Medium (15px)', large: 'Large (17px)',
    sign_in: 'Sign in to Talos Office', sign_in_desc: 'Sync your settings across devices.',
    sign_up: 'Create Talos Office Account', sign_up_desc: 'Join Talos Office to store and sync your documents.',
    email: 'Email address', password: 'Password', confirm_password: 'Confirm Password',
    full_name: 'Full Name', login: 'Sign In', register: 'Sign Up', logout: 'Sign Out',
    no_account: "Don't have an account? Sign Up", have_account: 'Already have an account? Sign In',
    forgot_password: 'Forgot password?', reset_password: 'Reset Password',
    back_to_login: 'Back to Sign In',
    edit_profile: 'Edit Profile', notif_updates: 'App Updates', notif_updates_desc: 'New version available.',
    notif_reminders: 'Reminders', notif_reminders_desc: 'Auto-save and recovery.',
    notif_aiTips: 'AI Tips', notif_aiTips_desc: 'Helpful AI productivity suggestions.',
    notif_sound: 'Sound Effects', notif_sound_desc: 'Play sound on notifications.',
    notif_desktop: 'Desktop Notifications', notif_desktop_desc: 'Show native OS notifications.',
    analytics: 'Usage Analytics', analytics_desc: 'Share anonymous data.',
    crash_reports: 'Crash Reports', crash_reports_desc: 'Send crash reports.',
    data_mgmt: 'Data Management', clear_data: 'Clear Local Data', export_data: 'Export My Data',
    about_title: 'About Talos Office', about_desc: 'Modern, offline-first AI productivity suite.',
    software_updates: 'Software Updates', check_updates: 'Check for Updates',
    checking: 'Checking...', up_to_date: '✓ You are on the latest version',
    minutes: 'minutes', copied: '✓ Copied to clipboard!',
    min: 'minute', error_fields: 'Please fill in all required fields.',
    error_password_match: 'Passwords do not match.',
    error_user_exists: 'An account with this email already exists.',
    error_invalid_login: 'Invalid email or password.',
    success_registered: 'Account created successfully! Logging you in...',
    version: 'Version 1.0.0 • Build 2026.08.16',
  },
  vi: {
    settings: 'Cài đặt', general: 'Tổng quát', appearance: 'Giao diện',
    account: 'Tài khoản', notifications: 'Thông báo', privacy: 'Bảo mật',
    about: 'Giới thiệu', save: 'Lưu thay đổi', saved: 'Đã lưu!',
    language: 'Ngôn ngữ', language_desc: 'Chọn ngôn ngữ ưa thích của bạn.',
    autoSave: 'Tự động lưu', autoSave_desc: 'Tự động lưu tài liệu định kỳ.',
    autoSave_interval: 'Khoảng thời gian lưu', autoSave_interval_desc: 'Bao lâu tự động lưu một lần.',
    spellCheck: 'Kiểm tra chính tả', spellCheck_desc: 'Đánh dấu lỗi chính tả khi gõ.',
    diagnostic: 'Công cụ chẩn đoán', diagnostic_desc: 'Tiện ích kiểm tra tích hợp nền tảng.',
    simulate_crash: 'Giả lập sự cố', test_notif: 'Thử thông báo',
    test_dialog: 'Thử hộp thoại', test_clipboard: 'Thử clipboard',
    theme: 'Chủ đề', light: 'Sáng', dark: 'Tối', system: 'Hệ thống',
    accent: 'Màu nhấn', compact: 'Chế độ gọn', compact_desc: 'Giảm khoảng cách bố cục.',
    animations: 'Hiệu ứng', animations_desc: 'Bật chuyển động mượt mà.',
    font_size: 'Cỡ chữ', small: 'Nhỏ (13px)', medium: 'Vừa (15px)', large: 'Lớn (17px)',
    sign_in: 'Đăng nhập Talos Office', sign_in_desc: 'Đồng bộ cài đặt và tài khoản trên nhiều thiết bị.',
    sign_up: 'Đăng ký tài khoản Talos Office', sign_up_desc: 'Tạo tài khoản mới để lưu và đồng bộ tài liệu.',
    email: 'Địa chỉ email', password: 'Mật khẩu', confirm_password: 'Xác nhận mật khẩu',
    full_name: 'Họ và tên', login: 'Đăng nhập', register: 'Đăng ký ngay', logout: 'Đăng xuất',
    no_account: 'Chưa có tài khoản? Đăng ký ngay', have_account: 'Đã có tài khoản? Đăng nhập',
    forgot_password: 'Quên mật khẩu?', reset_password: 'Đặt lại mật khẩu',
    back_to_login: 'Quay lại Đăng nhập',
    edit_profile: 'Sửa hồ sơ', notif_updates: 'Cập nhật ứng dụng', notif_updates_desc: 'Phiên bản mới có sẵn.',
    notif_reminders: 'Nhắc nhở', notif_reminders_desc: 'Lưu tự động và phục hồi.',
    notif_aiTips: 'Gợi ý AI', notif_aiTips_desc: 'Mẹo năng suất từ trợ lý AI.',
    notif_sound: 'Âm thanh', notif_sound_desc: 'Phát âm khi có thông báo.',
    notif_desktop: 'Thông báo hệ thống', notif_desktop_desc: 'Hiển thị thông báo từ HĐH.',
    analytics: 'Phân tích sử dụng', analytics_desc: 'Chia sẻ dữ liệu ẩn danh.',
    crash_reports: 'Báo cáo sự cố', crash_reports_desc: 'Gửi báo cáo lỗi tự động.',
    data_mgmt: 'Quản lý dữ liệu', clear_data: 'Xóa dữ liệu cục bộ', export_data: 'Xuất dữ liệu',
    about_title: 'Giới thiệu Talos Office', about_desc: 'Bộ phần mềm văn phòng thông minh hiện đại, hoạt động offline và cập nhật OTA từ xa.',
    software_updates: 'Cập nhật phần mềm', check_updates: 'Kiểm tra cập nhật',
    checking: 'Đang kiểm tra...', up_to_date: '✓ Bạn đang dùng phiên bản mới nhất',
    minutes: 'phút', copied: '✓ Đã sao chép vào clipboard!',
    min: 'phút', error_fields: 'Vui lòng nhập đầy đủ các trường thông tin.',
    error_password_match: 'Mật khẩu xác nhận không khớp!',
    error_user_exists: 'Email này đã được đăng ký tài khoản!',
    error_invalid_login: 'Email hoặc mật khẩu không chính xác!',
    success_registered: 'Tạo tài khoản thành công! Đang tự động đăng nhập...',
    version: 'Phiên bản 1.0.0 • Build 2026.08.16',
  },
  zh: {
    settings: '设置', general: '常规', appearance: '外观',
    account: '账户', notifications: '通知', privacy: '隐私',
    about: '关于', save: '保存更改', saved: '已保存!',
    language: '语言', language_desc: '选择您偏好的界面语言。',
    autoSave: '自动保存', autoSave_desc: '自动定期保存文档。',
    autoSave_interval: '自动保存间隔', autoSave_interval_desc: '自动保存频率。',
    spellCheck: '拼写检查', spellCheck_desc: '输入时标记拼写错误。',
    diagnostic: '诊断工具', diagnostic_desc: '平台集成测试实用程序。',
    simulate_crash: '模拟崩溃', test_notif: '测试通知',
    test_dialog: '测试对话框', test_clipboard: '测试剪贴板',
    theme: '主题', light: '浅色', dark: '深色', system: '跟随系统',
    accent: '强调色', compact: '紧凑模式', compact_desc: '减少布局间距。',
    animations: '动画效果', animations_desc: '启用流畅过渡动画。',
    font_size: '字体大小', small: '小 (13px)', medium: '中 (15px)', large: '大 (17px)',
    sign_in: '登录 OfficeX', sign_in_desc: '跨设备同步您的设置。',
    sign_up: '创建 OfficeX 账户', sign_up_desc: '注册以保存和同步文档。',
    email: '电子邮件', password: '密码', confirm_password: '确认密码',
    full_name: '姓名', login: '登录', register: '注册', logout: '退出',
    no_account: '还没有账户？立即注册', have_account: '已有账户？登录',
    forgot_password: '忘记密码？', reset_password: '重置密码',
    back_to_login: '返回登录',
    edit_profile: '编辑资料', notif_updates: '应用更新', notif_updates_desc: '有新版本时通知。',
    notif_reminders: '提醒', notif_reminders_desc: '自动保存和恢复提醒。',
    notif_sound: '声音效果', notif_sound_desc: '通知时播放声音。',
    notif_desktop: '桌面通知', notif_desktop_desc: '显示系统通知。',
    analytics: '使用分析', analytics_desc: '共享匿名使用数据。',
    crash_reports: '崩溃报告', crash_reports_desc: '自动发送崩溃报告。',
    data_mgmt: '数据管理', clear_data: '清除本地数据', export_data: '导出数据',
    about_title: '关于 OfficeX', about_desc: '现代离线优先生产力套件。',
    software_updates: '软件更新', check_updates: '检查更新',
    checking: '检查中...', up_to_date: '✓ 您正在使用最新版本',
    minutes: '分钟', copied: '✓ 已复制到剪贴板!',
    min: '分钟', error_fields: '请填写所有必填字段。',
    error_password_match: '两次输入的密码不一致！',
    error_user_exists: '该邮箱已被注册！',
    error_invalid_login: '邮箱或密码错误！',
    success_registered: '注册成功！正在为您自动登录...',
    version: '版本 1.0.0 • 构建 2026.08.16',
  },
  ja: {
    settings: '設定', general: '一般', appearance: '外観',
    account: 'アカウント', notifications: '通知', privacy: 'プライバシー',
    about: '情報', save: '変更を保存', saved: '保存済み!',
    language: '言語', language_desc: '使用する言語を選択してください。',
    autoSave: '自動保存', autoSave_desc: '定期的に自動保存。',
    autoSave_interval: '自動保存間隔', autoSave_interval_desc: '保存頻度。',
    spellCheck: 'スペルチェック', spellCheck_desc: '入力中にエラーを強調表示。',
    diagnostic: '診断ツール', diagnostic_desc: 'プラットフォーム統合テスト。',
    simulate_crash: 'クラッシュシミュレート', test_notif: '通知テスト',
    test_dialog: 'ダイアログテスト', test_clipboard: 'クリップボードテスト',
    theme: 'テーマ', light: 'ライト', dark: 'ダーク', system: 'システム',
    accent: 'アクセントカラー', compact: 'コンパクトモード', compact_desc: 'レイアウトを縮小。',
    animations: 'アニメーション', animations_desc: 'スムーズな遷移を有効化。',
    font_size: 'フォントサイズ', small: '小 (13px)', medium: '中 (15px)', large: '大 (17px)',
    sign_in: 'OfficeX にサインイン', sign_in_desc: '設定をデバイス間で同期。',
    sign_up: 'OfficeX アカウント作成', sign_up_desc: 'ドキュメントを同期するための新規登録。',
    email: 'メールアドレス', password: 'パスワード', confirm_password: 'パスワード確認',
    full_name: '氏名', login: 'サインイン', register: '新規登録', logout: 'サインアウト',
    no_account: 'アカウントをお持ちでないですか？新規登録', have_account: 'アカウントをお持ちですか？サインイン',
    forgot_password: 'パスワードをお忘れですか？', reset_password: 'パスワード再設定',
    back_to_login: 'サインインに戻る',
    edit_profile: 'プロフィール編集', notif_updates: 'アプリ更新', notif_updates_desc: '新バージョンが利用可能。',
    notif_reminders: 'リマインダー', notif_reminders_desc: '自動保存と復元。',
    notif_sound: '効果音', notif_sound_desc: '通知時に音を鳴らす。',
    notif_desktop: 'デスクトップ通知', notif_desktop_desc: 'OSの通知を表示。',
    analytics: '使用状況分析', analytics_desc: '匿名データを共有。',
    crash_reports: 'クラッシュレポート', crash_reports_desc: '自動的に送信。',
    data_mgmt: 'データ管理', clear_data: 'ローカルデータを削除', export_data: 'データをエクスポート',
    about_title: 'OfficeX について', about_desc: 'モダンなオフラインファーストの生産性スイート。',
    software_updates: 'ソフトウェア更新', check_updates: '更新を確認',
    checking: '確認中...', up_to_date: '✓ 最新バージョンです',
    minutes: '分', copied: '✓ クリップボードにコピーしました!',
    min: '分', error_fields: 'すべての項目を入力してください。',
    error_password_match: 'パスワードが一致しません！',
    error_user_exists: 'このメールアドレスは既に登録されています！',
    error_invalid_login: 'メールアドレスまたはパスワードが正しくありません！',
    success_registered: 'アカウントが作成されました！ログイン中...',
    version: 'バージョン 1.0.0 • ビルド 2026.08.16',
  },
  ko: {
    settings: '설정', general: '일반', appearance: '모양',
    account: '계정', notifications: '알림', privacy: '개인정보',
    about: '정보', save: '변경사항 저장', saved: '저장됨!',
    language: '언어', language_desc: '선호 언어를 선택하세요.',
    autoSave: '자동 저장', autoSave_desc: '문서를 자동으로 저장합니다.',
    autoSave_interval: '자동 저장 간격', autoSave_interval_desc: '저장 빈도.',
    spellCheck: '맞춤법 검사', spellCheck_desc: '입력 중 오류 강조.',
    diagnostic: '진단 도구', diagnostic_desc: '플랫폼 통합 테스트 유틸리티.',
    simulate_crash: '충돌 시뮬레이션', test_notif: '알림 테스트',
    test_dialog: '대화상자 테스트', test_clipboard: '클립보드 테스트',
    theme: '테마', light: '밝음', dark: '어두움', system: '시스템',
    accent: '강조색', compact: '컴팩트 모드', compact_desc: '레이아웃 간격 줄이기.',
    animations: '애니메이션', animations_desc: '부드러운 전환 활성화.',
    font_size: '글꼴 크기', small: '작음 (13px)', medium: '보통 (15px)', large: '큼 (17px)',
    sign_in: 'OfficeX 로그인', sign_in_desc: '기기 간 설정을 동기화합니다.',
    sign_up: 'OfficeX 계정 생성', sign_up_desc: '문서를 동기화하기 위한 새 계정 등록.',
    email: '이메일 주소', password: '비밀번호', confirm_password: '비밀번호 확인',
    full_name: '이름', login: '로그인', register: '회원가입', logout: '로그아웃',
    no_account: '계정이 없으신가요? 회원가입', have_account: '이미 계정이 있으신가요? 로그인',
    forgot_password: '비밀번호를 잊으셨나요?', reset_password: '비밀번호 재설정',
    back_to_login: '로그인으로 돌아가기',
    edit_profile: '프로필 편집', notif_updates: '앱 업데이트', notif_updates_desc: '새 버전 알림.',
    notif_reminders: '알림', notif_reminders_desc: '자동 저장 및 복구.',
    notif_sound: '효과음', notif_sound_desc: '알림 소리 재생.',
    notif_desktop: '데스크톱 알림', notif_desktop_desc: 'OS 알림 표시.',
    analytics: '사용 분석', analytics_desc: '익명 데이터 공유.',
    crash_reports: '충돌 보고서', crash_reports_desc: '자동으로 전송.',
    data_mgmt: '데이터 관리', clear_data: '로컬 데이터 삭제', export_data: '데이터 내보내기',
    about_title: 'OfficeX 정보', about_desc: '현대적인 오프라인 우선 생산성 제품군.',
    software_updates: '소프트웨어 업데이트', check_updates: '업데이트 확인',
    checking: '확인 중...', up_to_date: '✓ 최신 버전입니다',
    minutes: '분', copied: '✓ 클립보드에 복사됨!',
    min: '분', error_fields: '모든 항목을 입력해 주세요.',
    error_password_match: '비밀번호가 일치하지 않습니다!',
    error_user_exists: '이미 등록된 이메일입니다!',
    error_invalid_login: '이메일 또는 비밀번호가 올바르지 않습니다!',
    success_registered: '계정이 생성되었습니다! 자동 로그인 중...',
    version: '버전 1.0.0 • 빌드 2026.08.16',
  },
  fr: {
    settings: 'Paramètres', general: 'Général', appearance: 'Apparence',
    account: 'Compte', notifications: 'Notifications', privacy: 'Confidentialité',
    about: 'À propos', save: 'Enregistrer', saved: 'Enregistré!',
    language: 'Langue', language_desc: 'Sélectionnez votre langue préférée.',
    autoSave: 'Enregistrement auto', autoSave_desc: 'Sauvegarde automatique des documents.',
    autoSave_interval: 'Intervalle de sauvegarde', autoSave_interval_desc: 'Fréquence de sauvegarde.',
    spellCheck: 'Vérification orthographique', spellCheck_desc: 'Marquer les fautes.',
    diagnostic: 'Outils de diagnostic', diagnostic_desc: 'Test d\'intégration de la plateforme.',
    simulate_crash: 'Simuler un crash', test_notif: 'Tester la notification',
    test_dialog: 'Tester la boîte de dialogue', test_clipboard: 'Tester le presse-papier',
    theme: 'Thème', light: 'Clair', dark: 'Sombre', system: 'Système',
    accent: 'Couleur d\'accent', compact: 'Mode compact', compact_desc: 'Réduire l\'espacement.',
    animations: 'Animations', animations_desc: 'Activer les transitions.',
    font_size: 'Taille de police', small: 'Petit (13px)', medium: 'Moyen (15px)', large: 'Grand (17px)',
    sign_in: 'Se connecter à OfficeX', sign_in_desc: 'Synchroniser les paramètres.',
    sign_up: 'Créer un compte OfficeX', sign_up_desc: 'Inscrivez-vous pour synchroniser vos documents.',
    email: 'Adresse e-mail', password: 'Mot de passe', confirm_password: 'Confirmer le mot de passe',
    full_name: 'Nom complet', login: 'Se connecter', register: 'S\'inscrire', logout: 'Se déconnecter',
    no_account: 'Pas de compte ? S\'inscrire', have_account: 'Déjà un compte ? Se connecter',
    forgot_password: 'Mot de passe oublié ?', reset_password: 'Réinitialiser',
    back_to_login: 'Retour à la connexion',
    edit_profile: 'Modifier le profil', notif_updates: 'Mises à jour', notif_updates_desc: 'Nouvelle version disponible.',
    notif_reminders: 'Rappels', notif_reminders_desc: 'Sauvegarde et récupération.',
    notif_sound: 'Sons', notif_sound_desc: 'Jouer un son.',
    notif_desktop: 'Notifications bureau', notif_desktop_desc: 'Afficher les notifications OS.',
    analytics: 'Analytiques', analytics_desc: 'Partager des données anonymes.',
    crash_reports: 'Rapports de crash', crash_reports_desc: 'Envoyer automatiquement.',
    data_mgmt: 'Gestion des données', clear_data: 'Effacer les données', export_data: 'Exporter',
    about_title: 'À propos d\'OfficeX', about_desc: 'Suite de productivité moderne hors ligne.',
    software_updates: 'Mises à jour', check_updates: 'Vérifier les mises à jour',
    checking: 'Vérification...', up_to_date: '✓ Vous utilisez la dernière version',
    minutes: 'minutes', copied: '✓ Copié dans le presse-papier!',
    min: 'minute', error_fields: 'Veuillez remplir tous les champs.',
    error_password_match: 'Les mots de passe ne correspondent pas !',
    error_user_exists: 'Cet e-mail est déjà enregistré !',
    error_invalid_login: 'E-mail ou mot de passe incorrect !',
    success_registered: 'Compte créé avec succès ! Connexion en cours...',
    version: 'Version 1.0.0 • Build 2026.08.16',
  },
  de: {
    settings: 'Einstellungen', general: 'Allgemein', appearance: 'Darstellung',
    account: 'Konto', notifications: 'Benachrichtigungen', privacy: 'Datenschutz',
    about: 'Über', save: 'Änderungen speichern', saved: 'Gespeichert!',
    language: 'Sprache', language_desc: 'Wählen Sie Ihre bevorzugte Sprache.',
    autoSave: 'Automatisch speichern', autoSave_desc: 'Dokumente automatisch speichern.',
    autoSave_interval: 'Speicherintervall', autoSave_interval_desc: 'Wie oft automatisch speichern.',
    spellCheck: 'Rechtschreibprüfung', spellCheck_desc: 'Rechtschreibfehler hervorheben.',
    diagnostic: 'Diagnosewerkzeuge', diagnostic_desc: 'Tests für die Plattformintegration.',
    simulate_crash: 'Absturz simulieren', test_notif: 'Benachrichtigung testen',
    test_dialog: 'Dialog testen', test_clipboard: 'Zwischenablage testen',
    theme: 'Thema', light: 'Hell', dark: 'Dunkel', system: 'System',
    accent: 'Akzentfarbe', compact: 'Kompaktmodus', compact_desc: 'Abstände reduzieren.',
    animations: 'Animationen', animations_desc: 'Übergänge aktivieren.',
    font_size: 'Schriftgröße', small: 'Klein (13px)', medium: 'Mittel (15px)', large: 'Groß (17px)',
    sign_in: 'Bei OfficeX anmelden', sign_in_desc: 'Einstellungen synchronisieren.',
    sign_up: 'OfficeX-Konto erstellen', sign_up_desc: 'Registrieren, um Dokumente zu synchronisieren.',
    email: 'E-Mail-Adresse', password: 'Passwort', confirm_password: 'Passwort bestätigen',
    full_name: 'Vollständiger Name', login: 'Anmelden', register: 'Registrieren', logout: 'Abmelden',
    no_account: 'Noch kein Konto? Registrieren', have_account: 'Bereits ein Konto? Anmelden',
    forgot_password: 'Passwort vergessen?', reset_password: 'Passwort zurücksetzen',
    back_to_login: 'Zurück zur Anmeldung',
    edit_profile: 'Profil bearbeiten', notif_updates: 'App-Updates', notif_updates_desc: 'Neue Version verfügbar.',
    notif_reminders: 'Erinnerungen', notif_reminders_desc: 'Automatisches Speichern.',
    notif_sound: 'Töne', notif_sound_desc: 'Benachrichtigungston.',
    notif_desktop: 'Desktop-Benachrichtigungen', notif_desktop_desc: 'OS-Benachrichtigungen anzeigen.',
    analytics: 'Nutzungsanalyse', analytics_desc: 'Anonyme Daten teilen.',
    crash_reports: 'Absturzberichte', crash_reports_desc: 'Automatisch senden.',
    data_mgmt: 'Datenverwaltung', clear_data: 'Lokale Daten löschen', export_data: 'Daten exportieren',
    about_title: 'Über OfficeX', about_desc: 'Modernes offline-first Produktivitätspaket.',
    software_updates: 'Software-Updates', check_updates: 'Updates prüfen',
    checking: 'Prüfe...', up_to_date: '✓ Sie verwenden die neueste Version',
    minutes: 'Minuten', copied: '✓ In Zwischenablage kopiert!',
    min: 'Minute', error_fields: 'Bitte alle Felder ausfüllen.',
    error_password_match: 'Passwörter stimmen nicht überein!',
    error_user_exists: 'Diese E-Mail ist bereits registriert!',
    error_invalid_login: 'Ungültige E-Mail oder falsches Passwort!',
    success_registered: 'Konto erfolgreich erstellt! Sie werden angemeldet...',
    version: 'Version 1.0.0 • Build 2026.08.16',
  },
  es: {
    settings: 'Configuración', general: 'General', appearance: 'Apariencia',
    account: 'Cuenta', notifications: 'Notificaciones', privacy: 'Privacidad',
    about: 'Acerca de', save: 'Guardar cambios', saved: '¡Guardado!',
    language: 'Idioma', language_desc: 'Selecciona tu idioma preferido.',
    autoSave: 'Guardar automáticamente', autoSave_desc: 'Guardar documentos automáticamente.',
    autoSave_interval: 'Intervalo de guardado', autoSave_interval_desc: 'Frecuencia de guardado.',
    spellCheck: 'Corrector ortográfico', spellCheck_desc: 'Resaltar errores.',
    diagnostic: 'Herramientas de diagnóstico', diagnostic_desc: 'Pruebas de integración.',
    simulate_crash: 'Simular fallo', test_notif: 'Probar notificación',
    test_dialog: 'Probar diálogo', test_clipboard: 'Probar portapapeles',
    theme: 'Tema', light: 'Claro', dark: 'Oscuro', system: 'Sistema',
    accent: 'Color de acento', compact: 'Modo compacto', compact_desc: 'Reducir espaciado.',
    animations: 'Animaciones', animations_desc: 'Transiciones suaves.',
    font_size: 'Tamaño de fuente', small: 'Pequeño (13px)', medium: 'Mediano (15px)', large: 'Grande (17px)',
    sign_in: 'Iniciar sesión en OfficeX', sign_in_desc: 'Sincroniza tu configuración.',
    sign_up: 'Crear cuenta de OfficeX', sign_up_desc: 'Regístrate para sincronizar tus documentos.',
    email: 'Correo electrónico', password: 'Contraseña', confirm_password: 'Confirmar contraseña',
    full_name: 'Nombre completo', login: 'Iniciar sesión', register: 'Registrarse', logout: 'Cerrar sesión',
    no_account: '¿No tienes cuenta? Regístrate', have_account: '¿Ya tienes cuenta? Iniciar sesión',
    forgot_password: '¿Olvidaste tu contraseña?', reset_password: 'Restablecer contraseña',
    back_to_login: 'Volver a iniciar sesión',
    edit_profile: 'Editar perfil', notif_updates: 'Actualizaciones', notif_updates_desc: 'Nueva versión disponible.',
    notif_reminders: 'Recordatorios', notif_reminders_desc: 'Guardado automático.',
    notif_sound: 'Sonidos', notif_sound_desc: 'Reproducir sonido.',
    notif_desktop: 'Notificaciones de escritorio', notif_desktop_desc: 'Mostrar notificaciones del SO.',
    analytics: 'Análisis de uso', analytics_desc: 'Compartir datos anónimos.',
    crash_reports: 'Informes de fallos', crash_reports_desc: 'Enviar automáticamente.',
    data_mgmt: 'Gestión de datos', clear_data: 'Borrar datos locales', export_data: 'Exportar datos',
    about_title: 'Acerca de OfficeX', about_desc: 'Suite de productividad moderna sin conexión.',
    software_updates: 'Actualizaciones', check_updates: 'Buscar actualizaciones',
    checking: 'Comprobando...', up_to_date: '✓ Tienes la última versión',
    minutes: 'minutos', copied: '✓ ¡Copiado al portapapeles!',
    min: 'minuto', error_fields: 'Por favor completa todos los campos.',
    error_password_match: '¡Las contraseñas no coinciden!',
    error_user_exists: '¡Este correo electrónico ya está registrado!',
    error_invalid_login: '¡Correo o contraseña incorrectos!',
    success_registered: '¡Cuenta creada con éxito! Iniciando sesión...',
    version: 'Versión 1.0.0 • Build 2026.08.16',
  },
};

const LANG_LABELS: Record<Lang, string> = {
  en: '🇬🇧 English', vi: '🇻🇳 Tiếng Việt', zh: '🇨🇳 中文',
  ja: '🇯🇵 日本語', ko: '🇰🇷 한국어', fr: '🇫🇷 Français',
  de: '🇩🇪 Deutsch', es: '🇪🇸 Español',
};

// ─── Shared Preferences Types & Sync ──────────────────────────────────────────
export interface SharedPreferences {
  language: Lang;
  theme: 'light' | 'dark' | 'system';
  accent: string;
  compact: boolean;
  animations: boolean;
  fontSize: 'small' | 'medium' | 'large';
  autoSave: boolean;
  autoSaveInterval: number;
  spellCheck: boolean;
  notif: {
    updates: boolean;
    reminders: boolean;
    aiTips: boolean;
    sound: boolean;
    desktop?: boolean;
  };
  privacy: {
    analytics: boolean;
    crash: boolean;
  };
}

type SharedPreferencesPatch = Partial<Omit<SharedPreferences, 'notif' | 'privacy'>> & {
  notif?: Partial<SharedPreferences['notif']>;
  privacy?: Partial<SharedPreferences['privacy']>;
};

const DEFAULT_SHARED_PREFERENCES: SharedPreferences = {
  language: 'vi',
  theme: 'dark',
  accent: '#3b82f6',
  compact: false,
  animations: true,
  fontSize: 'medium',
  autoSave: true,
  autoSaveInterval: 60,
  spellCheck: true,
  notif: {
    updates: true,
    reminders: true,
    aiTips: true,
    sound: true,
    desktop: true,
  },
  privacy: {
    analytics: false,
    crash: true,
  },
};

const readStoredSetting = <T,>(key: string, def: T): T => {
  try {
    const stored = localStorage.getItem(`officex.${key}`);
    if (stored === null) return def;
    try { return JSON.parse(stored) as T; } catch { return stored as unknown as T; }
  } catch {
    return def;
  }
};

const readLocalSharedPreferences = (): SharedPreferences => ({
  language: (localStorage.getItem('officex.language') as Lang) || DEFAULT_SHARED_PREFERENCES.language,
  theme: readStoredSetting<'light' | 'dark' | 'system'>('theme', DEFAULT_SHARED_PREFERENCES.theme),
  accent: readStoredSetting<string>('accent', DEFAULT_SHARED_PREFERENCES.accent),
  compact: readStoredSetting<boolean>('compact', DEFAULT_SHARED_PREFERENCES.compact),
  animations: readStoredSetting<boolean>('animations', DEFAULT_SHARED_PREFERENCES.animations),
  fontSize: readStoredSetting<'small' | 'medium' | 'large'>('fontSize', DEFAULT_SHARED_PREFERENCES.fontSize),
  autoSave: readStoredSetting<boolean>('autoSave', DEFAULT_SHARED_PREFERENCES.autoSave),
  autoSaveInterval: readStoredSetting<number>('autoSaveInterval', DEFAULT_SHARED_PREFERENCES.autoSaveInterval),
  spellCheck: readStoredSetting<boolean>('spellCheck', DEFAULT_SHARED_PREFERENCES.spellCheck),
  notif: {
    updates: readStoredSetting<boolean>('notif.updates', DEFAULT_SHARED_PREFERENCES.notif.updates),
    reminders: readStoredSetting<boolean>('notif.reminders', DEFAULT_SHARED_PREFERENCES.notif.reminders),
    aiTips: readStoredSetting<boolean>('notif.aiTips', DEFAULT_SHARED_PREFERENCES.notif.aiTips),
    sound: readStoredSetting<boolean>('notif.sound', DEFAULT_SHARED_PREFERENCES.notif.sound),
    desktop: readStoredSetting<boolean>('notif.desktop', DEFAULT_SHARED_PREFERENCES.notif.desktop ?? true),
  },
  privacy: {
    analytics: readStoredSetting<boolean>('privacy.analytics', DEFAULT_SHARED_PREFERENCES.privacy.analytics),
    crash: readStoredSetting<boolean>('privacy.crash', DEFAULT_SHARED_PREFERENCES.privacy.crash),
  },
});

const mergeLocalPrefs = (base: SharedPreferences, patch: SharedPreferencesPatch): SharedPreferences => ({
  ...base,
  ...patch,
  notif: { ...base.notif, ...(patch.notif || {}) },
  privacy: { ...base.privacy, ...(patch.privacy || {}) },
});

const mirrorPrefsToLocalStorage = (prefs: SharedPreferences) => {
  try {
    localStorage.setItem('officex.language', prefs.language);
    localStorage.setItem('officex.theme', JSON.stringify(prefs.theme));
    localStorage.setItem('officex.accent', JSON.stringify(prefs.accent));
    localStorage.setItem('officex.compact', JSON.stringify(prefs.compact));
    localStorage.setItem('officex.animations', JSON.stringify(prefs.animations));
    localStorage.setItem('officex.fontSize', JSON.stringify(prefs.fontSize));
    localStorage.setItem('officex.autoSave', JSON.stringify(prefs.autoSave));
    localStorage.setItem('officex.autoSaveInterval', JSON.stringify(prefs.autoSaveInterval));
    localStorage.setItem('officex.spellCheck', JSON.stringify(prefs.spellCheck));
    localStorage.setItem('officex.notif.updates', JSON.stringify(prefs.notif.updates));
    localStorage.setItem('officex.notif.reminders', JSON.stringify(prefs.notif.reminders));
    localStorage.setItem('officex.notif.aiTips', JSON.stringify(prefs.notif.aiTips));
    localStorage.setItem('officex.notif.sound', JSON.stringify(prefs.notif.sound));
    if (typeof prefs.notif.desktop === 'boolean') {
      localStorage.setItem('officex.notif.desktop', JSON.stringify(prefs.notif.desktop));
    }
    localStorage.setItem('officex.privacy.analytics', JSON.stringify(prefs.privacy.analytics));
    localStorage.setItem('officex.privacy.crash', JSON.stringify(prefs.privacy.crash));
    localStorage.setItem('officex.preferences', JSON.stringify(prefs));
  } catch {}
};

// ─── Preferences Context ──────────────────────────────────────────────────────
type PrefsCtx = {
  prefs: SharedPreferences;
  updatePrefs: (patch: SharedPreferencesPatch) => Promise<void>;
  saveAllPrefs: () => Promise<void>;
};

const PreferencesContext = createContext<PrefsCtx>({
  prefs: DEFAULT_SHARED_PREFERENCES,
  updatePrefs: async () => {},
  saveAllPrefs: async () => {},
});

const usePreferences = () => useContext(PreferencesContext);

// ─── i18n Context ─────────────────────────────────────────────────────────────
type I18nCtx = { lang: Lang; t: (k: string) => string; setLang: (l: Lang) => void };
const I18nContext = createContext<I18nCtx>({ lang: 'vi', t: k => k, setLang: () => {} });
const useI18n = () => useContext(I18nContext);

const I18nProvider = ({ children }: { children: React.ReactNode }) => {
  const { prefs, updatePrefs } = usePreferences();
  const lang = prefs.language || 'vi';

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    document.documentElement.lang = l;
    void updatePrefs({ language: l });
  }, [updatePrefs]);

  const t = useCallback((k: string) => {
    return TRANSLATIONS[lang]?.[k] || TRANSLATIONS['en']?.[k] || k;
  }, [lang]);

  return <I18nContext.Provider value={{ lang, t, setLang }}>{children}</I18nContext.Provider>;
};

const PreferencesProvider = ({ children }: { children: React.ReactNode }) => {
  const [prefs, setPrefs] = useState<SharedPreferences>(() => readLocalSharedPreferences());

  useEffect(() => {
    let active = true;
    const prefApi = (window as any).electronAPI?.preferences;

    if (typeof prefApi?.get === 'function') {
      prefApi.get()
        .then((remote: any) => {
          if (!active || !remote || typeof remote !== 'object') return;
          const merged = mergeLocalPrefs(DEFAULT_SHARED_PREFERENCES, remote);
          setPrefs(merged);
          mirrorPrefsToLocalStorage(merged);
          applyUiPreferences(merged);
        })
        .catch(() => {
          applyUiPreferences(readLocalSharedPreferences());
        });
    } else {
      applyUiPreferences(readLocalSharedPreferences());
    }

    const unsub = typeof prefApi?.onChange === 'function'
      ? prefApi.onChange((updated: any) => {
          if (!active || !updated || typeof updated !== 'object') return;
          const merged = mergeLocalPrefs(DEFAULT_SHARED_PREFERENCES, updated);
          setPrefs(merged);
          mirrorPrefsToLocalStorage(merged);
          applyUiPreferences(merged);
        })
      : undefined;

    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const updatePrefs = useCallback(async (patch: SharedPreferencesPatch) => {
    let nextSnapshot: SharedPreferences = DEFAULT_SHARED_PREFERENCES;
    setPrefs((prev) => {
      nextSnapshot = mergeLocalPrefs(prev, patch);
      mirrorPrefsToLocalStorage(nextSnapshot);
      applyUiPreferences(nextSnapshot);
      return nextSnapshot;
    });

    const prefApi = (window as any).electronAPI?.preferences;
    try {
      if (typeof prefApi?.set === 'function') {
        const saved = await prefApi.set(patch);
        if (saved && typeof saved === 'object') {
          const merged = mergeLocalPrefs(DEFAULT_SHARED_PREFERENCES, saved);
          setPrefs(merged);
          mirrorPrefsToLocalStorage(merged);
          applyUiPreferences(merged);
        }
      } else {
        await invoke('preferences:set', patch);
      }
    } catch (err) {
      console.warn('[Settings] Failed to persist preferences via IPC:', err);
    }
  }, []);

  const saveAllPrefs = useCallback(async () => {
    mirrorPrefsToLocalStorage(prefs);
    applyUiPreferences(prefs);
    const prefApi = (window as any).electronAPI?.preferences;
    try {
      if (typeof prefApi?.set === 'function') {
        const saved = await prefApi.set(prefs);
        if (saved && typeof saved === 'object') {
          const merged = mergeLocalPrefs(DEFAULT_SHARED_PREFERENCES, saved);
          setPrefs(merged);
          mirrorPrefsToLocalStorage(merged);
          applyUiPreferences(merged);
        }
      } else {
        await invoke('preferences:set', prefs);
      }
    } catch (err) {
      console.warn('[Settings] Save Changes failed via IPC:', err);
    }
  }, [prefs]);

  return (
    <PreferencesContext.Provider value={{ prefs, updatePrefs, saveAllPrefs }}>
      {children}
    </PreferencesContext.Provider>
  );
};

// ─── Hooks & Theme Helpers ───────────────────────────────────────────────────
const applyThemeClass = (theme: string) => {
  const root = document.documentElement;
  const dark = theme === 'dark' || (theme !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  if (dark) root.classList.add('dark');
  else root.classList.remove('dark');
};

const hexToRgb = (hex: string): string => {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '59, 130, 246';
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
};

const syncPreferencesSnapshot = () => {
  try {
    const keys = [
      'autoSave', 'autoSaveInterval', 'spellCheck',
      'theme', 'accent', 'compact', 'animations', 'fontSize',
      'notif.updates', 'notif.reminders', 'notif.sound', 'notif.desktop',
      'privacy.analytics', 'privacy.crash',
    ];
    const snapshot: Record<string, unknown> = {};
    for (const k of keys) {
      const raw = localStorage.getItem(`officex.${k}`);
      if (raw !== null) {
        try { snapshot[k] = JSON.parse(raw); } catch { snapshot[k] = raw; }
      }
    }
    localStorage.setItem('officex.preferences', JSON.stringify(snapshot));
  } catch {}
};

const applyUiPreferences = (override?: SharedPreferences) => {
  const theme = override?.theme ?? readStoredSetting<string>('theme', 'dark');
  const accent = override?.accent ?? readStoredSetting<string>('accent', '#3b82f6');
  const compact = override?.compact ?? readStoredSetting<boolean>('compact', false);
  const animations = override?.animations ?? readStoredSetting<boolean>('animations', true);
  const fontSize = override?.fontSize ?? readStoredSetting<string>('fontSize', 'medium');

  applyThemeClass(theme);

  const root = document.documentElement;
  const accentRgb = hexToRgb(accent);
  root.style.setProperty('--officex-accent', accent);
  root.style.setProperty('--officex-accent-rgb', accentRgb);
  root.style.fontSize = fontSize === 'small' ? '14px' : fontSize === 'large' ? '18px' : '16px';
  root.classList.toggle('officex-compact', Boolean(compact));
  root.classList.toggle('officex-no-anim', !animations);

  let styleEl = document.getElementById('officex-dynamic-prefs') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'officex-dynamic-prefs';
    document.head.appendChild(styleEl);
  }
  const isCustomAccent = /^#[0-9a-fA-F]{3,6}$/.test(accent) && accent.toLowerCase() !== '#3b82f6';
  styleEl.textContent = `
    html.officex-compact main { padding: 1.25rem !important; }
    html.officex-compact aside nav button { padding-top: 0.4rem !important; padding-bottom: 0.4rem !important; }
    html.officex-compact .officex-row { padding-top: 0.625rem !important; padding-bottom: 0.625rem !important; }
    html.officex-no-anim *, html.officex-no-anim *::before, html.officex-no-anim *::after {
      animation-duration: 0.001ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.001ms !important;
      scroll-behavior: auto !important;
    }
    ${isCustomAccent ? `
      .bg-blue-500 { background-color: ${accent} !important; }
      .hover\\:bg-blue-600:hover { background-color: ${accent} !important; filter: brightness(0.92); }
      .text-blue-500, .text-blue-600, .dark .dark\\:text-blue-400 { color: ${accent} !important; }
      .border-blue-500 { border-color: ${accent} !important; }
      .bg-blue-50 { background-color: rgba(${accentRgb}, 0.1) !important; }
      .dark .dark\\:bg-blue-900\\/40, .dark .dark\\:bg-blue-900\\/30 { background-color: rgba(${accentRgb}, 0.22) !important; }
      .focus\\:ring-blue-500:focus { --tw-ring-color: ${accent} !important; }
    ` : ''}
  `;
  syncPreferencesSnapshot();
};

const playNotificationChime = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    setTimeout(() => { try { void ctx.close(); } catch {} }, 400);
  } catch {}
};

const useSetting = <T,>(key: string, def: T) => {
  const [val, setVal] = useState<T>(() => readStoredSetting<T>(key, def));
  const save = (v: T) => {
    setVal(v);
    try { localStorage.setItem(`officex.${key}`, JSON.stringify(v)); } catch {}
    syncPreferencesSnapshot();
    window.dispatchEvent(new CustomEvent('officex:prefs-changed', { detail: { key, value: v } }));
  };
  return [val, save] as const;
};

// ─── IPC ────────────────────────────────────────────────────────────────────
const getAPI = () => (window as any).electronAPI || (window as any).ipc || null;
const invoke = (channel: string, ...args: any[]) => {
  const api = getAPI();
  if (!api) return Promise.resolve(null);
  if (typeof api.invoke === 'function') return api.invoke(channel, ...args);
  return Promise.resolve(null);
};

// ─── UI Components ────────────────────────────────────────────────────────────
const Row = ({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }) => (
  <div className="officex-row flex items-center justify-between py-4 border-b border-gray-200 dark:border-gray-700 last:border-0">
    <div className="pr-4">
      <div className="font-medium text-gray-800 dark:text-gray-100">{label}</div>
      {desc && <div className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{desc}</div>}
    </div>
    <div className="flex-shrink-0">{children}</div>
  </div>
);

const Toggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => (
  <button onClick={() => onChange(!on)}
    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${on ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'}`}>
    <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
  </button>
);

const SelEl = ({ value, options, onChange }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) => (
  <select value={value} onChange={e => onChange(e.target.value)}
    className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

const Btn = ({ children, onClick, type = 'button', variant = 'primary', disabled = false, loading = false, className = '' }:
  { children: React.ReactNode; onClick?: () => void; type?: 'button' | 'submit'; variant?: 'primary' | 'outline' | 'danger' | 'ghost'; disabled?: boolean; loading?: boolean; className?: string }) => {
  const cls = { 
    primary: 'bg-blue-500 hover:bg-blue-600 text-white shadow-sm hover:shadow', 
    outline: 'border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100', 
    danger: 'bg-red-500 hover:bg-red-600 text-white shadow-sm hover:shadow', 
    ghost: 'hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300' 
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading}
      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-2 ${cls} ${(disabled || loading) ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}>
      {loading && <span className="animate-spin rounded-full h-3 w-3 border-b-2 border-current" />}
      {children}
    </button>
  );
};

// ─── General Panel ────────────────────────────────────────────────────────────
const GeneralPanel = () => {
  const { t, lang, setLang } = useI18n();
  const { prefs, updatePrefs, saveAllPrefs } = usePreferences();
  const [saved, setSaved] = useState(false);
  const [diagnosticStatus, setDiagnosticStatus] = useState('');

  const handleSave = async () => {
    await saveAllPrefs();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const intervalOptions = Array.from(new Set([1, 2, 5, 10, 15, 30, 60, prefs.autoSaveInterval]))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{t('general')} {t('settings')}</h2>
        <Btn onClick={() => void handleSave()} variant="primary">
          {saved ? <><Check size={14} />{t('saved')}</> : t('save')}
        </Btn>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-1">
        <Row label={t('language')} desc={t('language_desc')}>
          <SelEl value={lang}
            onChange={v => setLang(v as Lang)}
            options={Object.entries(LANG_LABELS).map(([k, l]) => ({ value: k, label: l }))} />
        </Row>
        <Row label={t('autoSave')} desc={t('autoSave_desc')}>
          <Toggle on={prefs.autoSave} onChange={v => void updatePrefs({ autoSave: v })} />
        </Row>
        {prefs.autoSave && (
          <Row label={t('autoSave_interval')} desc={t('autoSave_interval_desc')}>
            <SelEl value={String(prefs.autoSaveInterval)} onChange={v => void updatePrefs({ autoSaveInterval: Number(v) })}
              options={intervalOptions.map(n => ({ value: String(n), label: `${n} ${t('minutes')}` }))} />
          </Row>
        )}
        <Row label={t('spellCheck')} desc={t('spellCheck_desc')}>
          <Toggle on={prefs.spellCheck} onChange={v => void updatePrefs({ spellCheck: v })} />
        </Row>
      </div>

      {/* Diagnostic Tools */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5">
        <h3 className="font-semibold text-red-500 mb-1 flex items-center gap-2"><Cpu size={16} />{t('diagnostic')}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{t('diagnostic_desc')}</p>
        
        {diagnosticStatus && (
          <div className="mb-4 px-4 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-sm flex items-center gap-2 border border-blue-200 dark:border-blue-700">
            <Check size={16} className="text-blue-500" />
            <span>{diagnosticStatus}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <Btn 
            variant="danger" 
            onClick={async () => {
              setDiagnosticStatus('⚠️ Đang giả lập sự cố và đóng ứng dụng...');
              const a = getAPI();
              setTimeout(async () => {
                if (typeof a?.simulateCrash === 'function') {
                  await a.simulateCrash();
                } else {
                  await invoke('simulate-crash');
                }
              }, 500);
            }}
          >
            {t('simulate_crash')}
          </Btn>

          <Btn 
            variant="outline" 
            onClick={async () => {
              setDiagnosticStatus('🔔 Đã phát thông báo mẫu Native Windows!');
              setTimeout(() => setDiagnosticStatus(''), 4000);
              const a = getAPI();
              if (typeof a?.showNotification === 'function') {
                a.showNotification('OfficeX Notification', 'Đây là thông báo mẫu tích hợp từ OfficeX Suite!');
              } else {
                await invoke('show-notification', { 
                  title: 'OfficeX Notification', 
                  body: 'Đây là thông báo mẫu tích hợp từ OfficeX Suite!' 
                });
              }
            }}
          >
            {t('test_notif')}
          </Btn>

          <Btn 
            variant="outline" 
            onClick={async () => {
              setDiagnosticStatus('💬 Đang hiển thị Hộp thoại Hệ thống (Native Dialog)...');
              setTimeout(() => setDiagnosticStatus(''), 3000);
              const a = getAPI();
              if (typeof a?.showDialog === 'function') {
                await a.showDialog('OfficeX System Alert', 'Đây là Hộp thoại Native Windows Message Box được gọi từ React!');
              } else {
                const res = await invoke('show-dialog', { 
                  title: 'OfficeX System Alert', 
                  message: 'Đây là Hộp thoại Native Windows Message Box được gọi từ React!' 
                });
                if (!res) {
                  alert('OfficeX System Alert: Đây là Hộp thoại Native Windows Message Box!');
                }
              }
            }}
          >
            {t('test_dialog')}
          </Btn>

          <Btn 
            variant="outline" 
            onClick={async () => {
              const txt = 'OfficeX Platform Services diagnostic string ✓ [' + new Date().toLocaleTimeString() + ']';
              const a = getAPI();
              if (typeof a?.copyToClipboard === 'function') {
                await a.copyToClipboard(txt);
              } else {
                await invoke('copy-clipboard', txt);
              }
              try {
                await navigator.clipboard.writeText(txt);
              } catch {}
              setDiagnosticStatus('📋 Đã sao chép chuỗi chẩn đoán vào Bộ nhớ tạm (Clipboard)!');
              setTimeout(() => setDiagnosticStatus(''), 4000);
            }}
          >
            {t('test_clipboard')}
          </Btn>
        </div>
      </div>
    </div>
  );
};

// ─── Appearance Panel ─────────────────────────────────────────────────────────
const AppearancePanel = () => {
  const { t } = useI18n();
  const { prefs, updatePrefs, saveAllPrefs } = usePreferences();
  const [saved, setSaved] = useState(false);

  const themes = [
    { id: 'light' as const, labelKey: 'light', icon: <Sun size={20} /> },
    { id: 'dark' as const, labelKey: 'dark', icon: <Moon size={20} /> },
    { id: 'system' as const, labelKey: 'system', icon: <Monitor size={20} /> },
  ];
  const accents = ['#3b82f6', '#8b5cf6', '#ec4899', '#f97316', '#10b981', '#ef4444', '#06b6d4', '#84cc16'];

  const handleSave = async () => {
    await saveAllPrefs();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{t('appearance')}</h2>
        <Btn onClick={() => void handleSave()} variant="primary">
          {saved ? <><Check size={14} />{t('saved')}</> : t('save')}
        </Btn>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 space-y-5">
        <div>
          <h3 className="font-medium text-gray-700 dark:text-gray-300 mb-3">{t('theme')}</h3>
          <div className="grid grid-cols-3 gap-3">
            {themes.map(th => (
              <button key={th.id} onClick={() => void updatePrefs({ theme: th.id })}
                className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${prefs.theme === th.id ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30' : 'border-gray-200 dark:border-gray-600 hover:border-gray-300'}`}>
                <span className={prefs.theme === th.id ? 'text-blue-500' : 'text-gray-500'}>{th.icon}</span>
                <span className={`text-sm font-medium ${prefs.theme === th.id ? 'text-blue-600 dark:text-blue-400' : 'text-gray-600 dark:text-gray-300'}`}>{t(th.labelKey)}</span>
                {prefs.theme === th.id && <Check size={14} className="text-blue-500" />}
              </button>
            ))}
          </div>
        </div>
        <div>
          <h3 className="font-medium text-gray-700 dark:text-gray-300 mb-3">{t('accent')}</h3>
          <div className="flex gap-3 flex-wrap">
            {accents.map(c => (
              <button key={c} onClick={() => void updatePrefs({ accent: c })} style={{ backgroundColor: c }}
                className={`w-8 h-8 rounded-full border-4 transition-all ${prefs.accent === c ? 'border-gray-800 dark:border-white scale-110' : 'border-transparent'}`} />
            ))}
          </div>
        </div>
        <div className="pt-2 border-t border-gray-200 dark:border-gray-700 space-y-1">
          <Row label={t('compact')} desc={t('compact_desc')}><Toggle on={prefs.compact} onChange={v => void updatePrefs({ compact: v })} /></Row>
          <Row label={t('animations')} desc={t('animations_desc')}><Toggle on={prefs.animations} onChange={v => void updatePrefs({ animations: v })} /></Row>
          <Row label={t('font_size')} desc="">
            <SelEl value={prefs.fontSize} onChange={v => void updatePrefs({ fontSize: v as SharedPreferences['fontSize'] })}
              options={[{ value: 'small', label: t('small') }, { value: 'medium', label: t('medium') }, { value: 'large', label: t('large') }]} />
          </Row>
        </div>
      </div>
    </div>
  );
};

// ─── Account Panel (Synced with Desktop LicenseService / MongoDB via IPC) ────
interface LicenseUser {
  id: string;
  email: string;
  fullName: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'rejected' | 'blocked';
  planId: 'trial_3d' | '1m' | '3m' | '6m' | '1y';
  planName: string;
  registeredAt: number;
  registeredAtFormatted?: string;
  expiresAt: number;
  expiresAtFormatted?: string;
  licenseKey?: string;
  issuedBy?: string;
}

interface LicenseStatus {
  isLoggedIn: boolean;
  user: LicenseUser | null;
  isAdmin: boolean;
  isPendingApproval: boolean;
  canAccessApps: boolean;
  isExpired: boolean;
  isTrial: boolean;
  timeRemaining?: {
    formatted: string;
  };
  deviceInfo?: {
    hostname: string;
    primaryIp: string;
    deviceId: string;
  };
}

const SAVED_CREDENTIALS_KEY = 'talos.saved_credentials';

function loadSavedCredentials(): { email: string; password: string; remember: boolean } {
  try {
    const raw = localStorage.getItem(SAVED_CREDENTIALS_KEY);
    if (!raw) return { email: '', password: '', remember: false };
    const parsed = JSON.parse(raw);
    const decoded = parsed?.p ? decodeURIComponent(escape(atob(parsed.p))) : '';
    return {
      email: typeof parsed?.email === 'string' ? parsed.email : '',
      password: decoded,
      remember: Boolean(parsed?.email),
    };
  } catch {
    return { email: '', password: '', remember: false };
  }
}

async function saveCredentials(remember: boolean, email: string, password: string): Promise<void> {
  try {
    if (!remember) {
      localStorage.removeItem(SAVED_CREDENTIALS_KEY);
      return;
    }
    const encRes = await invoke('auth:encryptSecret', { secret: password }).catch(() => null);
    if (encRes?.encrypted && encRes.value) {
      localStorage.setItem(SAVED_CREDENTIALS_KEY, JSON.stringify({ email: email.trim().toLowerCase(), enc: encRes.value }));
      return;
    }
    // Never store plaintext/base64 passwords when OS encryption is unavailable
    localStorage.setItem(SAVED_CREDENTIALS_KEY, JSON.stringify({ email: email.trim().toLowerCase() }));
  } catch {}
}

const CLOUD_API_BASE = 'https://office-api.downloadtainguyen.com/api/v1';

const getStoredAuthToken = (): string | null => {
  try {
    return (
      localStorage.getItem('officex.accessToken') ||
      localStorage.getItem('accessToken') ||
      null
    );
  } catch {
    return null;
  }
};

const AccountPanel = () => {
  const { t } = useI18n();
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot'>('login');

  // Inline Edit Profile & Change Password UI state (when logged in)
  const [accountAction, setAccountAction] = useState<'none' | 'editName' | 'changePassword'>('none');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [pwStep, setPwStep] = useState<'request' | 'verify'>('request');
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwCode, setPwCode] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  // Form fields (prefill from remembered credentials if saved)
  const initialSaved = React.useMemo(() => loadSavedCredentials(), []);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialSaved.email);
  const [password, setPassword] = useState(initialSaved.password);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [rememberPassword, setRememberPassword] = useState(initialSaved.remember);
  const [planId, setPlanId] = useState<'trial_3d' | '1m' | '3m' | '6m' | '1y'>('trial_3d');

  const [loading, setLoading] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copiedKey, setCopiedKey] = useState(false);

  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);

  const fetchAccountStatus = useCallback(async () => {
    const licenseApi = (window as any).electronAPI?.license;
    try {
      const status = licenseApi?.getStatus
        ? await licenseApi.getStatus()
        : await invoke('license:getStatus');
      if (status && typeof status === 'object') {
        setLicenseStatus(status);
      }
    } catch (err) {
      console.warn('Could not fetch account license status:', err);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    localStorage.removeItem('officex.user');
    try {
      const raw = localStorage.getItem(SAVED_CREDENTIALS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.enc) {
          invoke('auth:decryptSecret', { value: parsed.enc }).then((dec: any) => {
            if (dec?.decrypted && typeof dec.value === 'string') {
              setEmail(parsed.email || '');
              setPassword(dec.value);
              setRememberPassword(true);
            }
          }).catch(() => {});
        }
      }
    } catch {}
    void fetchAccountStatus();

    const licenseApi = (window as any).electronAPI?.license;
    const ipc = (window as any).ipc;
    const unsubChanged = typeof licenseApi?.onChanged === 'function'
      ? licenseApi.onChanged(() => { void fetchAccountStatus(); })
      : typeof ipc?.on === 'function'
        ? ipc.on('license:changed', () => { void fetchAccountStatus(); })
        : undefined;

    const handleFocus = () => { void fetchAccountStatus(); };
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('focus', handleFocus);
      if (typeof unsubChanged === 'function') unsubChanged();
    };
  }, [fetchAccountStatus]);

  // ── Handle Registration ────────────────────────────────────────────────────
  const handleRegister = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setSuccess('');

    if (!name.trim() || !email.trim() || !password) {
      setError(t('error_fields'));
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      setError(t('error_password_match'));
      return;
    }

    setLoading(true);
    try {
      const licenseApi = (window as any).electronAPI?.license;
      const payload = {
        fullName: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        planId,
      };
      const res = licenseApi?.register
        ? await licenseApi.register(payload)
        : await invoke('license:register', payload);

      if (!res?.success) {
        setError(res?.message || 'Đăng ký thất bại.');
      } else {
        setSuccess(res.message || t('success_registered'));
        setPassword('');
        setConfirmPassword('');
        setAuthMode('login');
        await fetchAccountStatus();
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể kết nối dịch vụ tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  // ── Handle Login ───────────────────────────────────────────────────────────
  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setSuccess('');

    if (!email.trim() || !password) {
      setError(t('error_fields'));
      return;
    }

    setLoading(true);
    try {
      const licenseApi = (window as any).electronAPI?.license;
      const payload = {
        email: email.trim().toLowerCase(),
        password,
      };
      const res = licenseApi?.login
        ? await licenseApi.login(payload)
        : await invoke('license:login', payload);

      if (!res?.success) {
        setError(res?.message || t('error_invalid_login'));
      } else {
        await saveCredentials(rememberPassword, payload.email, password);
        setSuccess(res.message || '');
        if (!rememberPassword) setPassword('');
        await fetchAccountStatus();
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể kết nối dịch vụ tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  // ── Handle Google OAuth Login ────────────────────────────────────────────
  const handleGoogleLogin = async () => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const licenseApi = (window as any).electronAPI?.license;
      const res = licenseApi?.loginWithGoogle
        ? await licenseApi.loginWithGoogle()
        : await invoke('license:loginWithGoogle');
      if (res && res.success) {
        setSuccess(res.message || 'Đăng nhập Google thành công!');
        await fetchAccountStatus();
      } else {
        setError(res?.message || 'Đăng nhập Google thất bại.');
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể kết nối dịch vụ đăng nhập Google.');
    } finally {
      setLoading(false);
    }
  };

  // ── Handle Reset Password (2-step code verification via Desktop IPC / MongoDB) ──
  const handleForgot = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    setSuccess('');
    if (!email.trim()) {
      setError(t('error_fields'));
      return;
    }
    setLoading(true);
    try {
      const licenseApi = (window as any).electronAPI?.license;
      if (forgotStep === 'request') {
        const res = licenseApi?.requestPasswordReset
          ? await licenseApi.requestPasswordReset(email.trim())
          : await invoke('license:requestPasswordReset', { email: email.trim() });
        if (res && res.success) {
          setForgotStep('verify');
          setSuccess(res.message || 'Mã xác nhận 6 số đã được tạo (hiệu lực 15 phút).');
        } else {
          setError(res?.message || 'Chưa hỗ trợ đặt lại mật khẩu trên phiên bản này — vui lòng liên hệ Quản trị viên.');
        }
      } else {
        if (!/^\d{6}$/.test(resetCode.trim())) {
          setError('Vui lòng nhập mã xác nhận gồm 6 chữ số.');
          return;
        }
        if (newResetPassword.length < 6) {
          setError('Mật khẩu mới phải có ít nhất 6 ký tự.');
          return;
        }
        if (newResetPassword !== confirmResetPassword) {
          setError('Mật khẩu xác nhận không khớp.');
          return;
        }
        const res = licenseApi?.resetPassword
          ? await licenseApi.resetPassword({ email: email.trim(), code: resetCode.trim(), newPassword: newResetPassword })
          : await invoke('license:resetPassword', { email: email.trim(), code: resetCode.trim(), newPassword: newResetPassword });
        if (res && res.success) {
          setPassword(newResetPassword);
          setResetCode('');
          setNewResetPassword('');
          setConfirmResetPassword('');
          setForgotStep('request');
          setAuthMode('login');
          setSuccess(res.message || 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay.');
        } else {
          setError(res?.message || 'Mã xác nhận không đúng hoặc đã hết hạn.');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể kết nối dịch vụ đặt lại mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  // ── Handle Logout ──────────────────────────────────────────────────────────
  const handleLogout = async () => {
    setLoading(true);
    try {
      const licenseApi = (window as any).electronAPI?.license;
      if (licenseApi?.logout) {
        await licenseApi.logout();
      } else {
        await invoke('license:logout');
      }
      localStorage.removeItem('officex.user');
      const saved = loadSavedCredentials();
      setEmail(saved.email);
      setPassword(saved.password);
      setRememberPassword(saved.remember);
      if (!saved.password) {
        try {
          const raw = localStorage.getItem(SAVED_CREDENTIALS_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.enc) {
              const dec: any = await invoke('auth:decryptSecret', { value: parsed.enc });
              if (dec?.decrypted && typeof dec.value === 'string') {
                setEmail(parsed.email || '');
                setPassword(dec.value);
                setRememberPassword(true);
              }
            }
          }
        } catch {}
      }
      setConfirmPassword('');
      setName('');
      setError('');
      setSuccess('');
      setAuthMode('login');
      await fetchAccountStatus();
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLicenseKey = async (key: string) => {
    const a = getAPI();
    if (typeof a?.copyToClipboard === 'function') {
      await a.copyToClipboard(key);
    } else {
      await invoke('copy-clipboard', key);
    }
    try {
      await navigator.clipboard.writeText(key);
    } catch {}
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  // ── Handle Edit Display Name ─────────────────────────────────────────────
  const handleSaveDisplayName = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = editDisplayName.trim();
    if (trimmed.length < 2) {
      setProfileMsg({ type: 'error', text: 'Tên hiển thị phải có ít nhất 2 ký tự.' });
      return;
    }
    const token = getStoredAuthToken();
    if (!token) {
      setProfileMsg({
        type: 'info',
        text: 'Phiên đăng nhập Cloud API (JWT) chưa khả dụng và MongoLicenseService chưa hỗ trợ sửa tên trực tiếp. Vui lòng cập nhật qua cổng web hoặc khi đã đăng nhập Cloud API.',
      });
      return;
    }
    setProfileSaving(true);
    setProfileMsg(null);
    try {
      const resp = await fetch(`${CLOUD_API_BASE}/users/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ displayName: trimmed }),
      });
      if (!resp.ok) {
        let msg = `Không thể cập nhật tên hiển thị (HTTP ${resp.status}).`;
        try {
          const data = await resp.json();
          if (data?.message) msg = Array.isArray(data.message) ? data.message.join(', ') : String(data.message);
        } catch {}
        setProfileMsg({ type: 'error', text: msg });
        return;
      }
      setProfileMsg({ type: 'success', text: 'Đã cập nhật tên hiển thị thành công!' });
      setAccountAction('none');
      await fetchAccountStatus();
    } catch (err: any) {
      setProfileMsg({ type: 'error', text: err?.message || 'Lỗi kết nối máy chủ khi cập nhật tên hiển thị.' });
    } finally {
      setProfileSaving(false);
    }
  };

  // ── Handle Change Password (via Cloud API token or real Email OTP IPC) ──
  const handleSendPasswordCode = async () => {
    if (!user?.email) return;
    setPwSaving(true);
    setProfileMsg(null);
    try {
      const licenseApi = (window as any).electronAPI?.license;
      const res = licenseApi?.requestPasswordReset
        ? await licenseApi.requestPasswordReset(user.email)
        : await invoke('license:requestPasswordReset', { email: user.email });
      if (res && res.success) {
        setPwStep('verify');
        setProfileMsg({ type: 'success', text: res.message || 'Đã gửi mã xác nhận 6 số tới email của bạn (hiệu lực 15 phút).' });
      } else {
        setProfileMsg({ type: 'error', text: res?.message || 'Không thể gửi mã xác nhận đặt lại mật khẩu.' });
      }
    } catch (err: any) {
      setProfileMsg({ type: 'error', text: err?.message || 'Lỗi kết nối dịch vụ đặt lại mật khẩu.' });
    } finally {
      setPwSaving(false);
    }
  };

  const handleConfirmPasswordChange = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!user?.email) return;
    if (pwNew.length < 6) {
      setProfileMsg({ type: 'error', text: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
      return;
    }
    if (pwNew !== pwConfirm) {
      setProfileMsg({ type: 'error', text: 'Mật khẩu xác nhận không khớp.' });
      return;
    }
    setPwSaving(true);
    setProfileMsg(null);
    try {
      if (pwStep === 'verify') {
        if (!/^\d{6}$/.test(pwCode.trim())) {
          setProfileMsg({ type: 'error', text: 'Vui lòng nhập mã xác nhận gồm 6 chữ số.' });
          return;
        }
        const licenseApi = (window as any).electronAPI?.license;
        const res = licenseApi?.resetPassword
          ? await licenseApi.resetPassword({ email: user.email, code: pwCode.trim(), newPassword: pwNew })
          : await invoke('license:resetPassword', { email: user.email, code: pwCode.trim(), newPassword: pwNew });
        if (res && res.success) {
          setProfileMsg({ type: 'success', text: res.message || 'Đổi mật khẩu thành công!' });
          setPwCode('');
          setPwCurrent('');
          setPwNew('');
          setPwConfirm('');
          setPwStep('request');
          setAccountAction('none');
        } else {
          setProfileMsg({ type: 'error', text: res?.message || 'Mã xác nhận không đúng hoặc đã hết hạn.' });
        }
        return;
      }

      const token = getStoredAuthToken();
      if (!token) {
        setProfileMsg({
          type: 'info',
          text: 'Hãy bấm "Gửi mã xác nhận qua Email" bên trên để đổi mật khẩu an toàn trực tiếp qua hệ thống Talos Office.',
        });
        return;
      }
      if (!pwCurrent) {
        setProfileMsg({ type: 'error', text: 'Vui lòng nhập mật khẩu hiện tại.' });
        return;
      }
      const resp = await fetch(`${CLOUD_API_BASE}/users/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew }),
      });
      if (!resp.ok) {
        let msg = `Không thể đổi mật khẩu qua Cloud API (HTTP ${resp.status}). Bạn có thể dùng mã xác nhận Email.`;
        try {
          const data = await resp.json();
          if (data?.message) msg = Array.isArray(data.message) ? data.message.join(', ') : String(data.message);
        } catch {}
        setProfileMsg({ type: 'error', text: msg });
        return;
      }
      setProfileMsg({ type: 'success', text: 'Đã đổi mật khẩu thành công!' });
      setPwCurrent('');
      setPwNew('');
      setPwConfirm('');
      setAccountAction('none');
    } catch (err: any) {
      setProfileMsg({ type: 'error', text: err?.message || 'Không thể đổi mật khẩu.' });
    } finally {
      setPwSaving(false);
    }
  };

  const user = licenseStatus?.user || null;
  const loggedIn = Boolean(licenseStatus?.isLoggedIn && user);

  const statusBadge = (() => {
    if (!licenseStatus || !user) return null;
    if (licenseStatus.isPendingApproval) {
      return {
        label: 'Chờ Admin duyệt',
        cls: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300',
      };
    }
    if (user.status === 'blocked') {
      return {
        label: 'Đã bị khóa',
        cls: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
      };
    }
    if (licenseStatus.isExpired && !licenseStatus.isAdmin) {
      return {
        label: 'Đã hết hạn',
        cls: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300',
      };
    }
    return {
      label: 'Đã xác thực',
      cls: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300',
    };
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{t('account')}</h2>
        <Btn variant="ghost" onClick={() => void fetchAccountStatus()} disabled={statusLoading}>
          <RefreshCw size={14} className={statusLoading ? 'animate-spin' : ''} />
          <span>Làm mới</span>
        </Btn>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden shadow-sm">
        {statusLoading ? (
          <div className="p-10 flex items-center justify-center gap-3 text-sm text-gray-500 dark:text-gray-400">
            <RefreshCw size={18} className="animate-spin text-blue-500" />
            <span>Đang đồng bộ thông tin tài khoản...</span>
          </div>
        ) : loggedIn && user ? (
          /* ── User Profile View ── */
          <div className="p-8">
            <div className="flex flex-col md:flex-row items-center gap-6 pb-8 border-b border-gray-200 dark:border-gray-700">
              <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white text-4xl font-bold shadow-lg ring-4 ring-blue-500/20">
                {(user.fullName || user.email || 'U').trim().charAt(0).toUpperCase()}
              </div>
              <div className="text-center md:text-left flex-1">
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
                  <h3 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{user.fullName}</h3>
                  {licenseStatus?.isAdmin && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <Crown size={12} /> Admin VIP
                    </span>
                  )}
                  {statusBadge && (
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1 ${statusBadge.cls}`}>
                      <UserCheck size={12} /> {statusBadge.label}
                    </span>
                  )}
                </div>
                <p className="text-gray-500 dark:text-gray-400 mt-1">{user.email}</p>
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                  Thành viên từ: {user.registeredAtFormatted || new Date(user.registeredAt || Date.now()).toLocaleDateString('vi-VN')}
                </p>
              </div>
              <div className="flex flex-col gap-2 w-full md:w-auto">
                <Btn
                  variant="outline"
                  onClick={() => {
                    setProfileMsg(null);
                    setEditDisplayName(user.fullName || '');
                    setAccountAction(accountAction === 'editName' ? 'none' : 'editName');
                  }}
                >
                  <User size={15} /> Sửa tên hiển thị
                </Btn>
                <Btn
                  variant="outline"
                  onClick={() => {
                    setProfileMsg(null);
                    setPwStep('request');
                    setPwCode('');
                    setPwCurrent('');
                    setPwNew('');
                    setPwConfirm('');
                    setAccountAction(accountAction === 'changePassword' ? 'none' : 'changePassword');
                  }}
                >
                  <KeyRound size={15} /> Đổi mật khẩu
                </Btn>
                <Btn variant="danger" onClick={handleLogout} loading={loading} disabled={loading}>
                  <LogOut size={15} /> {t('logout')}
                </Btn>
              </div>
            </div>

            {profileMsg && (
              <div className={`mt-4 px-4 py-2.5 rounded-xl text-sm flex items-start gap-2 border ${
                profileMsg.type === 'success'
                  ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800'
                  : profileMsg.type === 'info'
                  ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                  : 'bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800'
              }`}>
                {profileMsg.type === 'success' ? <Check size={16} className="mt-0.5 flex-shrink-0" /> : <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />}
                <span>{profileMsg.text}</span>
              </div>
            )}

            {accountAction === 'editName' && (
              <form onSubmit={handleSaveDisplayName} className="mt-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700 space-y-3">
                <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">Sửa tên hiển thị</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={editDisplayName}
                    onChange={e => setEditDisplayName(e.target.value)}
                    placeholder="Nhập tên hiển thị mới"
                    className="flex-1 px-3.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <Btn type="submit" loading={profileSaving} disabled={profileSaving}>
                    <Check size={14} /> Lưu tên
                  </Btn>
                  <Btn variant="ghost" onClick={() => setAccountAction('none')}>Hủy</Btn>
                </div>
              </form>
            )}

            {accountAction === 'changePassword' && (
              <form onSubmit={handleConfirmPasswordChange} className="mt-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-sm font-semibold text-gray-800 dark:text-gray-100">Đổi mật khẩu</div>
                  {pwStep === 'request' && (
                    <Btn variant="outline" onClick={() => void handleSendPasswordCode()} loading={pwSaving} disabled={pwSaving}>
                      <Mail size={14} /> Gửi mã xác nhận qua Email
                    </Btn>
                  )}
                </div>

                {pwStep === 'verify' ? (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Mã xác nhận 6 số gửi tới {user.email}</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={pwCode}
                      onChange={e => setPwCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="w-full px-3.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm font-mono tracking-[0.25em] focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Mật khẩu hiện tại (khi dùng Cloud API)</label>
                    <input
                      type="password"
                      value={pwCurrent}
                      onChange={e => setPwCurrent(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Mật khẩu mới</label>
                    <input
                      type="password"
                      value={pwNew}
                      onChange={e => setPwNew(e.target.value)}
                      placeholder="Tối thiểu 6 ký tự"
                      className="w-full px-3.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Xác nhận mật khẩu mới</label>
                    <input
                      type="password"
                      value={pwConfirm}
                      onChange={e => setPwConfirm(e.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                      className="w-full px-3.5 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Btn type="submit" loading={pwSaving} disabled={pwSaving}>
                    <Check size={14} /> Xác nhận đổi mật khẩu
                  </Btn>
                  {pwStep === 'verify' && (
                    <Btn variant="outline" onClick={() => void handleSendPasswordCode()} disabled={pwSaving}>
                      Gửi lại mã
                    </Btn>
                  )}
                  <Btn variant="ghost" onClick={() => setAccountAction('none')}>Hủy</Btn>
                </div>
              </form>
            )}

            {/* Real License & Subscription Info */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-6">
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200/60 dark:border-gray-700/60 text-center">
                <div className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">Gói bản quyền</div>
                <div className="text-lg font-bold text-purple-500 mt-1">
                  {licenseStatus?.isAdmin ? 'Admin VIP Vĩnh Viễn' : (user.planName || user.planId)}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200/60 dark:border-gray-700/60 text-center">
                <div className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">Thời hạn</div>
                <div className="text-lg font-bold text-green-500 mt-1">
                  {licenseStatus?.timeRemaining?.formatted || user.expiresAtFormatted || '—'}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200/60 dark:border-gray-700/60 text-center">
                <div className="text-xs text-gray-500 dark:text-gray-400 uppercase font-semibold">Đơn vị cấp</div>
                <div className="text-lg font-bold text-blue-500 mt-1">{user.issuedBy || 'Talos Office'}</div>
              </div>
            </div>

            {user.licenseKey && (
              <div className="mt-4 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200/60 dark:border-gray-700/60 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-gray-500 dark:text-gray-400 font-semibold uppercase flex items-center gap-1.5">
                    <ShieldCheck size={13} className="text-blue-500" />
                    <span>Mã bản quyền</span>
                  </div>
                  <div className="font-mono text-xs text-gray-700 dark:text-gray-200 truncate mt-0.5">{user.licenseKey}</div>
                </div>
                <Btn variant="outline" onClick={() => void handleCopyLicenseKey(user.licenseKey!)}>
                  {copiedKey ? <><Check size={13} /> Đã sao chép</> : <><Copy size={13} /> Sao chép</>}
                </Btn>
              </div>
            )}

            {licenseStatus?.deviceInfo && (
              <div className="mt-3 text-xs text-gray-400 dark:text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
                <span>Thiết bị: {licenseStatus.deviceInfo.hostname}</span>
                <span>ID: {licenseStatus.deviceInfo.deviceId}</span>
                <span>IP: {licenseStatus.deviceInfo.primaryIp}</span>
              </div>
            )}
          </div>
        ) : (
          /* ── Login / Register / Forgot Password View ── */
          <div className="p-8 max-w-md mx-auto">
            {/* Header Tabs: Đăng nhập vs Đăng ký */}
            <div className="flex bg-gray-100 dark:bg-gray-700/60 p-1 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setForgotStep('request'); setError(''); setSuccess(''); }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all flex items-center justify-center gap-2 ${authMode === 'login' ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'}`}
              >
                <LogIn size={15} /> {t('login')}
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('register'); setForgotStep('request'); setError(''); setSuccess(''); }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all flex items-center justify-center gap-2 ${authMode === 'register' ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-600 dark:text-gray-400 hover:text-gray-900'}`}
              >
                <UserPlus size={15} /> {t('register')}
              </button>
            </div>

            <div className="text-center mb-6">
              {authMode === 'login' ? (
                <div className="flex justify-center mb-3">
                  <IconLauncher size={56} className="drop-shadow-md" />
                </div>
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-500 flex items-center justify-center mx-auto mb-3 shadow-inner">
                  {authMode === 'register' ? <UserPlus size={26} /> : <KeyRound size={26} />}
                </div>
              )}
              <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">
                {authMode === 'register' ? t('sign_up') : authMode === 'forgot' ? t('reset_password') : t('sign_in')}
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {authMode === 'register' ? t('sign_up_desc') : authMode === 'forgot' ? 'Nhập email để nhận liên kết đặt lại mật khẩu' : t('sign_in_desc')}
              </p>
            </div>

            {/* Error Message */}
            {error && (
              <div className="mb-4 px-4 py-2.5 bg-red-50 dark:bg-red-900/30 text-red-600 dark:text-red-400 text-sm rounded-xl flex items-center gap-2 border border-red-200 dark:border-red-800">
                <AlertCircle size={16} className="flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Success Message */}
            {success && (
              <div className="mb-4 px-4 py-2.5 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-sm rounded-xl flex items-center gap-2 border border-green-200 dark:border-green-800">
                <Check size={16} className="flex-shrink-0" />
                <span>{success}</span>
              </div>
            )}

            {/* ── Mode: REGISTER ── */}
            {authMode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">{t('full_name')}</label>
                  <div className="relative">
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="text" 
                      placeholder="Ví dụ: Nguyễn Văn A" 
                      value={name} 
                      onChange={e => setName(e.target.value)} 
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">{t('email')}</label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="email" 
                      placeholder="name@example.com" 
                      value={email} 
                      onChange={e => setEmail(e.target.value)} 
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">{t('password')}</label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="password" 
                      placeholder="••••••••" 
                      value={password} 
                      onChange={e => setPassword(e.target.value)} 
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">{t('confirm_password')}</label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="password" 
                      placeholder="••••••••" 
                      value={confirmPassword} 
                      onChange={e => setConfirmPassword(e.target.value)} 
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">Gói đăng ký</label>
                  <select
                    value={planId}
                    onChange={e => setPlanId(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  >
                    <option value="trial_3d">Dùng thử 3 Ngày (Miễn phí)</option>
                    <option value="1m">Gói 1 Tháng (99.000đ)</option>
                    <option value="3m">Gói 3 Tháng (269.000đ)</option>
                    <option value="6m">Gói 6 Tháng (499.000đ)</option>
                    <option value="1y">Gói VIP 1 Năm (899.000đ)</option>
                  </select>
                </div>

                <Btn type="submit" loading={loading} disabled={loading} className="w-full justify-center py-3 mt-2 text-base font-semibold shadow-md">
                  <UserPlus size={16} /> {t('register')}
                </Btn>

                <p className="text-center text-xs text-gray-500 dark:text-gray-400 mt-4">
                  {t('have_account')}{' '}
                  <button type="button" onClick={() => { setAuthMode('login'); setForgotStep('request'); setError(''); }} className="text-blue-500 font-semibold hover:underline">
                    {t('login')}
                  </button>
                </p>
              </form>
            )}

            {/* ── Mode: LOGIN ── */}
            {authMode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">{t('email')}</label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="email" 
                      placeholder="name@example.com" 
                      value={email} 
                      onChange={e => setEmail(e.target.value)} 
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider">{t('password')}</label>
                    <button 
                      type="button" 
                      onClick={() => { setAuthMode('forgot'); setForgotStep('request'); setError(''); setSuccess(''); }} 
                      className="text-xs text-blue-500 hover:underline font-medium"
                    >
                      {t('forgot_password')}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input 
                      type="password" 
                      placeholder="••••••••" 
                      value={password} 
                      onChange={e => setPassword(e.target.value)} 
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" 
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberPassword}
                    onChange={e => setRememberPassword(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Ghi nhớ mật khẩu</span>
                </label>

                <Btn type="submit" loading={loading} disabled={loading} className="w-full justify-center py-3 mt-2 text-base font-semibold shadow-md">
                  <LogIn size={16} /> {t('login')}
                </Btn>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleGoogleLogin()}
                  className="w-full py-2.5 px-4 rounded-xl border border-gray-300 dark:border-gray-600 bg-white hover:bg-gray-50 text-gray-800 text-sm font-semibold shadow-sm flex items-center justify-center gap-2.5 transition-all disabled:opacity-60"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"/>
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3c-1.07.72-2.44 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.1A12 12 0 0 0 12 24z"/>
                    <path fill="#FBBC05" d="M5.3 14.31A7.2 7.2 0 0 1 4.92 12c0-.8.14-1.58.38-2.31v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.41l4.01-3.1z"/>
                    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.59l4.01 3.1C6.24 6.86 8.88 4.75 12 4.75z"/>
                  </svg>
                  <span>Tiếp tục với Google</span>
                </button>

                <p className="text-center text-xs text-gray-500 dark:text-gray-400 mt-4">
                  {t('no_account')}{' '}
                  <button type="button" onClick={() => { setAuthMode('register'); setForgotStep('request'); setError(''); setSuccess(''); }} className="text-blue-500 font-semibold hover:underline">
                    {t('register')}
                  </button>
                </p>
              </form>
            )}

            {/* ── Mode: FORGOT PASSWORD (2-Step Reset Code) ── */}
            {authMode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">{t('email')}</label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="email"
                      placeholder="name@example.com"
                      value={email}
                      disabled={forgotStep === 'verify'}
                      onChange={e => setEmail(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all disabled:opacity-60"
                    />
                  </div>
                </div>

                {forgotStep === 'verify' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">Mã xác nhận (6 chữ số)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="123456"
                        value={resetCode}
                        onChange={e => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm tracking-[0.35em] text-center font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                      />
                      <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                        Mã 6 số đã được gửi tới email của bạn (hiệu lực 15 phút). Kiểm tra cả mục Thư rác (Spam).
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">Mật khẩu mới</label>
                      <input
                        type="password"
                        placeholder="Tối thiểu 6 ký tự"
                        value={newResetPassword}
                        onChange={e => setNewResetPassword(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wider mb-1.5">Xác nhận mật khẩu mới</label>
                      <input
                        type="password"
                        placeholder="Nhập lại mật khẩu mới"
                        value={confirmResetPassword}
                        onChange={e => setConfirmResetPassword(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                      />
                    </div>
                  </>
                )}

                <Btn type="submit" loading={loading} disabled={loading} className="w-full justify-center py-2.5">
                  <KeyRound size={16} /> {forgotStep === 'request' ? 'Gửi mã xác nhận đặt lại' : t('reset_password')}
                </Btn>

                <div className="flex items-center justify-center gap-4 text-xs text-gray-500 dark:text-gray-400 mt-4">
                  {forgotStep === 'verify' && (
                    <button type="button" onClick={() => { setForgotStep('request'); setResetCode(''); setError(''); setSuccess(''); }} className="text-gray-500 hover:underline">
                      Gửi lại mã khác
                    </button>
                  )}
                  <button type="button" onClick={() => { setAuthMode('login'); setForgotStep('request'); setError(''); setSuccess(''); }} className="text-blue-500 font-semibold hover:underline">
                    {t('back_to_login')}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Notifications Panel ──────────────────────────────────────────────────────
const NotificationsPanel = () => {
  const { t } = useI18n();
  const { prefs, updatePrefs, saveAllPrefs } = usePreferences();
  const [testNote, setTestNote] = useState('');
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    await saveAllPrefs();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleTestNotification = async () => {
    if (prefs.notif.sound) playNotificationChime();
    if (prefs.notif.desktop ?? true) {
      await invoke('show-notification', {
        title: 'Talos Office',
        body: 'Thông báo thử nghiệm đã được bật và hoạt động bình thường.',
      });
    }
    const parts: string[] = [];
    if (prefs.notif.desktop ?? true) parts.push('Desktop');
    if (prefs.notif.sound) parts.push('Âm thanh');
    setTestNote(parts.length > 0 ? `✓ Đã gửi thông báo thử (${parts.join(' + ')}).` : 'Đang tắt cả thông báo Desktop và Âm thanh.');
    setTimeout(() => setTestNote(''), 3500);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{t('notifications')}</h2>
        <div className="flex items-center gap-2">
          <Btn variant="outline" onClick={() => void handleTestNotification()}>
            <Bell size={14} /> Thử thông báo
          </Btn>
          <Btn variant="primary" onClick={() => void handleSave()}>
            {saved ? <><Check size={14} />{t('saved')}</> : t('save')}
          </Btn>
        </div>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-1">
        <Row label={t('notif_updates')} desc={t('notif_updates_desc')}><Toggle on={prefs.notif.updates} onChange={v => void updatePrefs({ notif: { updates: v } })} /></Row>
        <Row label={t('notif_reminders')} desc={t('notif_reminders_desc')}><Toggle on={prefs.notif.reminders} onChange={v => void updatePrefs({ notif: { reminders: v } })} /></Row>
        <Row label={t('notif_aiTips') === 'notif_aiTips' ? 'AI Tips' : t('notif_aiTips')} desc={t('notif_aiTips_desc') === 'notif_aiTips_desc' ? 'Helpful AI productivity suggestions.' : t('notif_aiTips_desc')}><Toggle on={prefs.notif.aiTips} onChange={v => void updatePrefs({ notif: { aiTips: v } })} /></Row>
        <Row label={t('notif_sound')} desc={t('notif_sound_desc')}><Toggle on={prefs.notif.sound} onChange={v => void updatePrefs({ notif: { sound: v } })} /></Row>
        <Row label={t('notif_desktop')} desc={t('notif_desktop_desc')}><Toggle on={prefs.notif.desktop ?? true} onChange={v => void updatePrefs({ notif: { desktop: v } })} /></Row>
      </div>
      {testNote && (
        <div className="text-xs px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
          {testNote}
        </div>
      )}
    </div>
  );
};

// ─── Privacy Panel ────────────────────────────────────────────────────────────
const PrivacyPanel = () => {
  const { t } = useI18n();
  const { prefs, updatePrefs, saveAllPrefs } = usePreferences();
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    await saveAllPrefs();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{t('privacy')}</h2>
        <Btn variant="primary" onClick={() => void handleSave()}>
          {saved ? <><Check size={14} />{t('saved')}</> : t('save')}
        </Btn>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-1">
        <Row label={t('analytics')} desc={`${t('analytics_desc')} (${prefs.privacy.analytics ? 'Đang bật' : 'Đã tắt'})`}><Toggle on={prefs.privacy.analytics} onChange={v => void updatePrefs({ privacy: { analytics: v } })} /></Row>
        <Row label={t('crash_reports')} desc={`${t('crash_reports_desc')} (${prefs.privacy.crash ? 'Đang bật' : 'Đã tắt'})`}><Toggle on={prefs.privacy.crash} onChange={v => void updatePrefs({ privacy: { crash: v } })} /></Row>
      </div>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5">
        <h3 className="font-semibold text-gray-700 dark:text-gray-300 mb-3 flex items-center gap-2"><Shield size={16} />{t('data_mgmt')}</h3>
        <div className="flex gap-3 flex-wrap">
          <Btn variant="outline" onClick={() => {
            if (!window.confirm(t('clear_data') + '?')) return;
            try { localStorage.clear(); } catch {}
            window.location.reload();
          }}>{t('clear_data')}</Btn>
          <Btn variant="outline" onClick={async () => {
            const data: Record<string, unknown> = {};
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (!k || !k.startsWith('officex.')) continue;
              if (/password|credential|secret|token/i.test(k)) continue;
              const raw = localStorage.getItem(k);
              try { data[k] = raw !== null ? JSON.parse(raw) : null; } catch { data[k] = raw; }
            }
            const json = JSON.stringify({ exportedAt: new Date().toISOString(), settings: data }, null, 2);
            const fileName = `talos-office-settings-${new Date().toISOString().slice(0, 10)}.json`;
            const res: any = await invoke('dialog:showSaveDialog', { title: t('export_data'), defaultPath: fileName, filters: [{ name: 'JSON', extensions: ['json'] }] });
            if (res && !res.canceled && res.filePath) {
              const ok = await invoke('fs:writeFile', { path: res.filePath, content: json });
              alert(ok ? `${t('export_data')} ✓\n${res.filePath}` : `${t('export_data')} ✗`);
            } else if (res === null) {
              const blob = new Blob([json], { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = fileName;
              a.click();
              URL.revokeObjectURL(a.href);
            }
          }}>{t('export_data')}</Btn>
        </div>
      </div>
    </div>
  );
};

// ─── About Panel ──────────────────────────────────────────────────────────────
interface UpdateStatusInfo {
  currentVersion: string;
  latestVersion?: string;
  hasUpdate: boolean;
  notes?: string;
  error?: string;
}

const CONFETTI_SPECS = [
  { left: '10%', delay: '0s', color: '#3b82f6', size: 7 },
  { left: '18%', delay: '0.12s', color: '#10b981', size: 8 },
  { left: '26%', delay: '0.05s', color: '#8b5cf6', size: 6 },
  { left: '34%', delay: '0.18s', color: '#f59e0b', size: 7 },
  { left: '44%', delay: '0.08s', color: '#06b6d4', size: 8 },
  { left: '54%', delay: '0.22s', color: '#10b981', size: 6 },
  { left: '63%', delay: '0.03s', color: '#3b82f6', size: 8 },
  { left: '72%', delay: '0.15s', color: '#f59e0b', size: 7 },
  { left: '81%', delay: '0.1s', color: '#8b5cf6', size: 6 },
  { left: '90%', delay: '0.2s', color: '#06b6d4', size: 7 },
];

const OTA_PIPELINE_STEPS = [
  { label: 'Kết nối OTA', threshold: 5 },
  { label: 'Tải gói vá', threshold: 75 },
  { label: 'Xác thực SHA-256', threshold: 82 },
  { label: 'Cài đặt nóng', threshold: 100 },
];

const AboutPanel = ({ onVersionChange }: { onVersionChange?: (version: string) => void }) => {
  const { t } = useI18n();
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [readyToRestart, setReadyToRestart] = useState(false);
  const [checkedOnce, setCheckedOnce] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateStatusInfo>({
    currentVersion: '1.0.0',
    hasUpdate: false,
  });
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [progressStatus, setProgressStatus] = useState('');
  const [showSpotlightModal, setShowSpotlightModal] = useState(false);

  const checkUpdates = useCallback(async (manual = false) => {
    const api = (window as any).electronAPI;
    setChecking(true);
    if (manual) {
      setProgressText('');
      setProgressPct(0);
      setProgressStatus('');
    }
    try {
      const res = api?.getUpdateStatus
        ? await api.getUpdateStatus()
        : await invoke('update:getStatus');
      if (res && typeof res === 'object') {
        const currentVersion = res.currentVersion || '1.0.0';
        setUpdateInfo({
          currentVersion,
          latestVersion: res.latestVersion,
          hasUpdate: Boolean(res.hasUpdate),
          notes: res.notes,
          error: res.error,
        });
        onVersionChange?.(currentVersion);
        setCheckedOnce(true);
      } else if (manual) {
        setUpdateInfo((prev) => ({ ...prev, error: 'Không kết nối được dịch vụ cập nhật OTA.' }));
        setCheckedOnce(true);
      }
    } catch (err: any) {
      if (manual) {
        setUpdateInfo((prev) => ({ ...prev, error: err?.message || 'Lỗi kiểm tra cập nhật.' }));
        setCheckedOnce(true);
      }
    } finally {
      setChecking(false);
    }
  }, [onVersionChange]);

  useEffect(() => {
    void checkUpdates(false);
    const api = (window as any).electronAPI;
    const unsubAvail = api?.onUpdateAvailable?.((info: any) => {
      if (!info) return;
      const currentVersion = info.currentVersion || '1.0.0';
      setUpdateInfo({
        currentVersion,
        latestVersion: info.latestVersion,
        hasUpdate: Boolean(info.hasUpdate),
        notes: info.notes,
        error: info.error,
      });
      onVersionChange?.(currentVersion);
      setCheckedOnce(true);
    });
    const unsubProgress = api?.onUpdateProgress?.((data: any) => {
      if (!data) return;
      if (data.upToDate) {
        // No update available: stop the spinner instead of freezing at 99%.
        setUpdating(false);
        setReadyToRestart(false);
        setShowSpotlightModal(false);
        setProgressPct(0);
        setProgressText('');
        setProgressStatus(typeof data.status === 'string' ? data.status : '');
        setUpdateInfo((prev) => ({ ...prev, hasUpdate: false, error: undefined }));
        setCheckedOnce(true);
        return;
      }
      if (data.error) {
        setUpdating(false);
        setUpdateInfo((prev) => ({ ...prev, error: String(data.error) }));
        setProgressText('');
        setProgressStatus(String(data.error));
        return;
      }
      if (data.readyToRestart) {
        setUpdating(false);
        setReadyToRestart(true);
        setProgressPct(100);
        if (readStoredSetting<boolean>('notif.sound', false)) playNotificationChime();
        if (readStoredSetting<boolean>('notif.desktop', true) && readStoredSetting<boolean>('notif.updates', true)) {
          void invoke('show-notification', {
            title: 'Talos Office — Cập nhật sẵn sàng',
            body: 'Bản cập nhật đã tải xong. Bấm Khởi động lại để áp dụng.',
          });
        }
        const doneMsg = data.status || '✓ Cập nhật thành công! Bấm Khởi động lại để áp dụng.';
        setProgressStatus(doneMsg);
        setProgressText(doneMsg);
        setShowSpotlightModal(true);
        void checkUpdates(false);
      } else if (typeof data.status === 'string' && data.status) {
        setUpdating(true);
        const numPct = typeof data.progress === 'number' ? Math.max(0, Math.min(99, Math.round(data.progress))) : undefined;
        if (numPct !== undefined) setProgressPct((prev) => Math.max(prev, numPct));
        setProgressStatus(data.status);
        const pct = numPct !== undefined ? ` (${numPct}%)` : '';
        setProgressText(`${data.status}${pct}`);
      }
    });
    return () => {
      if (typeof unsubAvail === 'function') unsubAvail();
      if (typeof unsubProgress === 'function') unsubProgress();
    };
  }, [checkUpdates, onVersionChange]);

  const startUpdate = async () => {
    const api = (window as any).electronAPI;
    setUpdating(true);
    setReadyToRestart(false);
    setUpdateInfo((prev) => ({ ...prev, error: undefined }));
    setProgressPct(5);
    setProgressStatus('Đang kết nối máy chủ OTA và chuẩn bị gói cập nhật...');
    setProgressText('Đang khởi chạy trình cập nhật Talos Office...');
    setShowSpotlightModal(true);
    try {
      if (api?.checkForUpdates) {
        await api.checkForUpdates();
      } else {
        await invoke('check-update');
      }
    } catch (err: any) {
      setUpdating(false);
      setUpdateInfo((prev) => ({ ...prev, error: err?.message || 'Không thể khởi chạy trình cập nhật.' }));
      setProgressText('');
    }
  };

  const triggerRestart = () => {
    const api = (window as any).electronAPI;
    if (api?.quitAndInstall) void api.quitAndInstall();
    else void invoke('quit-and-install');
  };

  const pctDisplay = readyToRestart ? 100 : Math.max(0, Math.min(100, progressPct));
  const activeStepIdx = readyToRestart
    ? OTA_PIPELINE_STEPS.length
    : OTA_PIPELINE_STEPS.findIndex((s) => pctDisplay < s.threshold);
  const currentStepLabel = readyToRestart
    ? 'Hoàn thành 4/4 bước'
    : OTA_PIPELINE_STEPS[activeStepIdx >= 0 ? activeStepIdx : OTA_PIPELINE_STEPS.length - 1].label;

  return (
    <div className="space-y-6">
      <style>{`
        @keyframes oxShimmerSweep {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(220%); }
        }
        @keyframes oxGlowBlue {
          0%, 100% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.45), 0 6px 18px -4px rgba(37, 99, 235, 0.35); }
          50% { box-shadow: 0 0 0 7px rgba(37, 99, 235, 0), 0 10px 24px -4px rgba(37, 99, 235, 0.55); }
        }
        @keyframes oxGlowGreen {
          0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45), 0 6px 18px -4px rgba(16, 185, 129, 0.35); }
          50% { box-shadow: 0 0 0 7px rgba(16, 185, 129, 0), 0 10px 24px -4px rgba(16, 185, 129, 0.55); }
        }
        @keyframes oxModalPop {
          0% { transform: scale(0.92) translateY(8px); opacity: 0; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes oxCheckDraw {
          0% { stroke-dashoffset: 36; }
          100% { stroke-dashoffset: 0; }
        }
        @keyframes oxConfettiFall {
          0% { transform: translateY(-10px) rotate(0deg); opacity: 1; }
          100% { transform: translateY(115px) rotate(320deg); opacity: 0; }
        }
        .ox-shimmer-fill::after {
          content: "";
          position: absolute;
          inset: 0;
          width: 45%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent);
          animation: oxShimmerSweep 1.25s infinite ease-in-out;
        }
        .ox-glow-blue { animation: oxGlowBlue 2.2s infinite; }
        .ox-glow-green { animation: oxGlowGreen 2s infinite; }
        .ox-modal-pop { animation: oxModalPop 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .ox-check-draw {
          stroke-dasharray: 36;
          stroke-dashoffset: 36;
          animation: oxCheckDraw 0.45s 0.08s ease-out forwards;
        }
        .ox-confetti-dot { animation: oxConfettiFall 1.5s cubic-bezier(0.2, 0.8, 0.3, 1) forwards; }
      `}</style>
      <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100">{t('about_title')}</h2>
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-6 space-y-4">
        <div className="flex items-center gap-4">
          <IconLauncher size={64} className="drop-shadow-md shrink-0" />
          <div>
            <h3 className="text-xl font-bold text-gray-800 dark:text-gray-100">Talos Office</h3>
            <p className="text-gray-500 dark:text-gray-400 text-sm">Phiên bản v{updateInfo.currentVersion} • T&amp;L Ecosystem</p>
          </div>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{t('about_desc')}</p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          {[['Electron', '30.x'], ['React', '18.x'], ['TypeScript', '5.x'], ['Vite', '5.x']].map(([n, v]) => (
            <div key={n} className="flex justify-between px-3 py-2 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
              <span className="text-gray-500 dark:text-gray-400">{n}</span>
              <span className="font-mono text-xs text-gray-700 dark:text-gray-300">{v}</span>
            </div>
          ))}
        </div>
        <div className="pt-4 border-t border-gray-200 dark:border-gray-700 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-medium text-gray-700 dark:text-gray-300">{t('software_updates')}</h4>
            {updateInfo.hasUpdate && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 flex items-center gap-1">
                <ArrowUpCircle size={12} /> Có bản mới v{updateInfo.latestVersion}
              </span>
            )}
          </div>

          {updateInfo.hasUpdate ? (
            <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-900/25 border border-blue-200 dark:border-blue-800 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">
                    Phiên bản mới v{updateInfo.latestVersion} đã sẵn sàng
                  </p>
                  {updateInfo.notes && (
                    <p className="text-xs text-blue-700/80 dark:text-blue-300/80 mt-1">{updateInfo.notes}</p>
                  )}
                </div>
              </div>
              {(updating || readyToRestart) && (
                <div className="p-3 rounded-lg bg-white/80 dark:bg-gray-900/50 border border-blue-200/80 dark:border-blue-800/60 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className={readyToRestart ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-300'}>
                      {progressText || currentStepLabel}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono tabular-nums text-gray-700 dark:text-gray-200">{pctDisplay}%</span>
                      <button
                        type="button"
                        onClick={() => setShowSpotlightModal(true)}
                        className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        Hiện hộp thoại
                      </button>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-blue-100 dark:bg-gray-800 overflow-hidden relative">
                    <div
                      className={`h-full rounded-full transition-all duration-300 relative overflow-hidden ${
                        readyToRestart
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                          : 'bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400 ox-shimmer-fill'
                      }`}
                      style={{ width: `${pctDisplay}%` }}
                    />
                  </div>
                </div>
              )}
              {updateInfo.error && !updating && !readyToRestart && (
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">⚠ {updateInfo.error}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {readyToRestart ? (
                  <button
                    type="button"
                    onClick={triggerRestart}
                    className="ox-glow-green inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-sm font-semibold transition-all active:scale-95 cursor-pointer"
                  >
                    <RefreshCw size={15} /> Khởi động lại để áp dụng
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startUpdate()}
                    disabled={updating}
                    className={`${updating ? 'opacity-80 cursor-not-allowed' : 'ox-glow-blue cursor-pointer hover:from-blue-500 hover:to-indigo-500 active:scale-95'} inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold transition-all`}
                  >
                    {updating ? (
                      <>
                        <RefreshCw size={15} className="animate-spin" /> Đang cập nhật ({pctDisplay}%)...
                      </>
                    ) : (
                      <>
                        <Download size={15} /> Cập nhật lên v{updateInfo.latestVersion}
                      </>
                    )}
                  </button>
                )}
                <Btn onClick={() => void checkUpdates(true)} loading={checking} disabled={checking || updating} variant="outline">
                  <RefreshCw size={14} /> {checking ? t('checking') : t('check_updates')}
                </Btn>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {updateInfo.error ? (
                <p className="text-sm text-amber-600 dark:text-amber-400">⚠ {updateInfo.error}</p>
              ) : checkedOnce ? (
                <p className="text-sm text-green-600 dark:text-green-400">
                  {t('up_to_date')} (v{updateInfo.currentVersion})
                </p>
              ) : null}
              {progressText && <p className="text-xs text-blue-600 dark:text-blue-400">{progressText}</p>}
              <Btn onClick={() => void checkUpdates(true)} loading={checking} variant="outline">
                <RefreshCw size={14} /> {checking ? t('checking') : t('check_updates')}
              </Btn>
            </div>
          )}
        </div>
      </div>

      {/* Spotlight Overlay Modal (Mẫu 4) */}
      {showSpotlightModal && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md">
          <div className="ox-modal-pop relative w-full max-w-md rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-6 shadow-2xl space-y-5 overflow-hidden">
            {readyToRestart && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden z-20">
                {CONFETTI_SPECS.map((c, idx) => (
                  <span
                    key={idx}
                    className="ox-confetti-dot absolute rounded-sm"
                    style={{
                      left: c.left,
                      top: '-8px',
                      width: c.size,
                      height: c.size + 1,
                      backgroundColor: c.color,
                      animationDelay: c.delay,
                    }}
                  />
                ))}
              </div>
            )}

            <div className="relative z-10 flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 shadow-lg ${
                  updateInfo.error && !updating && !readyToRestart
                    ? 'bg-gradient-to-br from-rose-500 to-amber-500 text-white'
                    : readyToRestart
                    ? 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white'
                    : 'bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 relative'
                }`}
              >
                {updateInfo.error && !updating && !readyToRestart ? (
                  <AlertCircle size={24} />
                ) : readyToRestart ? (
                  <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path className="ox-check-draw" d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <>
                    <span className="absolute inset-0 rounded-2xl border-2 border-blue-400/50 animate-ping" />
                    <IconLauncher size={30} />
                  </>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h4 className="text-base font-bold text-gray-900 dark:text-gray-100">
                  {updateInfo.error && !updating && !readyToRestart
                    ? 'Cập nhật gặp sự cố'
                    : readyToRestart
                    ? `Cập nhật v${updateInfo.latestVersion || ''} hoàn tất!`
                    : `Đang cập nhật Talos Office ${updateInfo.latestVersion ? `v${updateInfo.latestVersion}` : ''}`}
                </h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">
                  {updateInfo.error && !updating && !readyToRestart
                    ? updateInfo.error
                    : readyToRestart
                    ? 'Bản vá đã được xác minh chữ ký SHA-256 an toàn.'
                    : progressStatus || 'Đang kết nối máy chủ OTA...'}
                </p>
              </div>
            </div>

            <div className="relative z-10 space-y-2">
              <div className="flex justify-between items-center text-xs font-semibold">
                <span className={readyToRestart ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'}>
                  {currentStepLabel}
                </span>
                <span className="font-mono tabular-nums text-gray-800 dark:text-gray-100">{pctDisplay}%</span>
              </div>
              <div className="h-3 w-full rounded-full bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 overflow-hidden">
                <div
                  className={`h-full rounded-full relative overflow-hidden transition-all duration-300 ${
                    readyToRestart
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                      : 'bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400 ox-shimmer-fill'
                  }`}
                  style={{ width: `${pctDisplay}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1.5">
                {OTA_PIPELINE_STEPS.map((st, idx) => {
                  const done = readyToRestart || pctDisplay >= st.threshold;
                  const active = !readyToRestart && idx === activeStepIdx;
                  return (
                    <div key={st.label} className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                          done
                            ? 'bg-emerald-500 text-white'
                            : active
                            ? 'bg-blue-600 text-white ring-2 ring-blue-500/30'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-400 border border-gray-200 dark:border-gray-700'
                        }`}
                      >
                        {done ? '✓' : idx + 1}
                      </span>
                      <span
                        className={`text-[11px] truncate ${
                          done
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : active
                            ? 'text-blue-600 dark:text-blue-300 font-semibold'
                            : 'text-gray-400'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative z-10 flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSpotlightModal(false)}
                className="px-3.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
              >
                {readyToRestart ? 'Để sau' : 'Ẩn xuống nền'}
              </button>
              {updateInfo.error && !updating && !readyToRestart && (
                <button
                  type="button"
                  onClick={() => void startUpdate()}
                  className="ox-glow-blue px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                >
                  Thử lại
                </button>
              )}
              {readyToRestart && (
                <button
                  type="button"
                  onClick={triggerRestart}
                  className="ox-glow-green inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw size={13} /> Khởi động lại ngay
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── Main Settings App Layout ─────────────────────────────────────────────────
type Tab = 'general' | 'appearance' | 'account' | 'notifications' | 'privacy' | 'about';

const AppInner = () => {
  const { t } = useI18n();
  const [active, setActive] = useState<Tab>('general');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [hasUpdateBadge, setHasUpdateBadge] = useState(false);

  // Apply all saved UI preferences (theme, accent, font size, compact, animations) on startup.
  useEffect(() => {
    applyUiPreferences();
    const onPrefs = () => applyUiPreferences();
    window.addEventListener('officex:prefs-changed', onPrefs);
    window.addEventListener('storage', onPrefs);
    return () => {
      window.removeEventListener('officex:prefs-changed', onPrefs);
      window.removeEventListener('storage', onPrefs);
    };
  }, []);
  useEffect(() => {
    const api = (window as any).electronAPI;
    const syncVer = async () => {
      try {
        const res = api?.getUpdateStatus ? await api.getUpdateStatus() : await invoke('update:getStatus');
        if (res?.currentVersion) setAppVersion(res.currentVersion);
        if (typeof res?.hasUpdate === 'boolean') {
          setHasUpdateBadge(res.hasUpdate && readStoredSetting<boolean>('notif.updates', true));
        }
      } catch {}
    };
    void syncVer();
    const unsub = api?.onUpdateAvailable?.((info: any) => {
      if (info?.currentVersion) setAppVersion(info.currentVersion);
      const allowUpdates = readStoredSetting<boolean>('notif.updates', true);
      if (typeof info?.hasUpdate === 'boolean') {
        setHasUpdateBadge(info.hasUpdate && allowUpdates);
        if (info.hasUpdate && allowUpdates) {
          if (readStoredSetting<boolean>('notif.sound', false)) playNotificationChime();
          if (readStoredSetting<boolean>('notif.desktop', true) && info.latestVersion) {
            void invoke('show-notification', {
              title: 'Talos Office — Có bản cập nhật mới',
              body: `Phiên bản v${info.latestVersion} đã sẵn sàng trong Cài đặt.`,
            });
          }
        }
      }
    });
    return () => { if (typeof unsub === 'function') unsub(); };
  }, []);

  const tabs: { id: Tab; labelKey: string; icon: React.ReactNode }[] = [
    { id: 'general', labelKey: 'general', icon: <SettingsIcon size={18} /> },
    { id: 'appearance', labelKey: 'appearance', icon: <Palette size={18} /> },
    { id: 'account', labelKey: 'account', icon: <User size={18} /> },
    { id: 'notifications', labelKey: 'notifications', icon: <Bell size={18} /> },
    { id: 'privacy', labelKey: 'privacy', icon: <Shield size={18} /> },
    { id: 'about', labelKey: 'about', icon: <Info size={18} /> },
  ];

  const panels: Record<Tab, React.ReactNode> = {
    general: <GeneralPanel />, 
    appearance: <AppearancePanel />,
    account: <AccountPanel />, 
    notifications: <NotificationsPanel />,
    privacy: <PrivacyPanel />, 
    about: <AboutPanel onVersionChange={setAppVersion} />,
  };

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-sans">
      <aside className="w-56 bg-white dark:bg-gray-800 border-r border-gray-200 dark:border-gray-700 flex flex-col">
        <div className="px-5 py-6">
          <h1 className="text-xl font-bold bg-gradient-to-r from-blue-500 to-purple-600 bg-clip-text text-transparent">{t('settings')}</h1>
        </div>
        <nav className="flex-1 px-3 space-y-0.5">
          {tabs.map(tab => (
            <button key={tab.id} onClick={() => setActive(tab.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${active === tab.id ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 font-semibold' : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700/60 hover:text-gray-900 dark:hover:text-gray-100'}`}>
              <span>{tab.icon}</span>
              <span className="flex-1 text-left">{t(tab.labelKey)}</span>
              {tab.id === 'about' && hasUpdateBadge && (
                <span className="relative flex h-2 w-2" title="Có bản cập nhật mới">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
                </span>
              )}
              {active === tab.id && <ChevronRight size={14} className="text-blue-400" />}
            </button>
          ))}
        </nav>
        <div className="p-4 text-xs text-center text-gray-400 dark:text-gray-600">Talos Office v{appVersion}</div>
      </aside>
      <main className="flex-1 overflow-y-auto p-8">
        <div className="max-w-2xl mx-auto">{panels[active]}</div>
      </main>
    </div>
  );
};

export default function App() {
  return (
    <PreferencesProvider>
      <I18nProvider>
        <AppInner />
      </I18nProvider>
    </PreferencesProvider>
  );
}
