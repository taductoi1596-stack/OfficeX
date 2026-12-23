<div align="center">

# 🏢 OfficeX Suite

**Bộ ứng dụng văn phòng hiện đại, hiệu năng cao tích hợp AI (Word, Excel, PowerPoint, Launcher)**

[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-blue.svg)](https://github.com/taductoi1596-stack/OfficeX)
[![Electron](https://img.shields.io/badge/Electron-30.5.1-47848F.svg)](https://electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.4-3178C6.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB.svg)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF.svg)](https://vitejs.dev/)
[![Turbo](https://img.shields.io/badge/Monorepo-Turborepo-EF4444.svg)](https://turbo.build/)

---

</div>

## 📖 Giới thiệu (Overview)

**OfficeX Suite** là bộ ứng dụng văn phòng thế hệ mới dành cho máy tính (Desktop App), được xây dựng trên kiến trúc **Monorepo** với TypeScript, React và Electron. Dự án cung cấp đầy đủ các công cụ soạn thảo văn bản, bảng tính, trình chiếu và trợ lý trí tuệ nhân tạo (AI Assistant) với giao diện người dùng thân thiện, trực quan và tốc độ xử lý vượt trội.

---

## 📸 Giao diện ứng dụng (Application Screenshots)

### 1. Workplace Launcher (Bảng điều khiển trung tâm)
> Giao diện quản lý toàn diện các ứng dụng trong bộ Suite, tài liệu mở gần đây và trạng thái hệ thống.

![Workplace Launcher](assets/images/launcher.png)

---

### 2. Workplace Excel (Ứng dụng Bảng tính & Dịch thuật AI)
> Xử lý dữ liệu bảng biểu, tính toán công thức, tương thích định dạng `.xlsx` và `.xls` (BIFF8 OLE2), tích hợp tính năng **Dịch thuật AI**.

![Workplace Excel](assets/images/excel.png)

---

### 3. Workplace Word (Ứng dụng Soạn thảo văn bản)
> Trình soạn thảo văn bản đa năng hỗ trợ `.docx`, định dạng văn bản nâng cao, bảng biểu và thanh công cụ Ribbon chuẩn mực.

![Workplace Word](assets/images/word.png)

---

### 4. Workplace PowerPoint (Ứng dụng Trình chiếu)
> Thiết kế bài thuyết trình đa phương tiện với hệ thống slide deck mượt mà và trực quan.

![Workplace PowerPoint](assets/images/powerpoint.png)

---

## ✨ Tính năng nổi bật (Key Features)

### 📊 Workplace Excel
- **Tương thích định dạng đa dạng**:
  - Hỗ trợ định dạng hiện đại **`.xlsx` (OpenXML)** với đầy đủ kiểu dáng và cấu trúc trang tính.
  - Hỗ trợ định dạng cổ điển **`.xls` (Excel 97-2003 BIFF8 / OLE2 Compound Document)**: đọc chính xác các ô trộn (Merged Cells), màu nền ô (Yellow response cells), độ rộng cột (`COLINFO`), bảng chuỗi Unicode (`SST`).
  - Hỗ trợ tệp **`.csv`**, **`.tsv`** với khả năng tự động nhận diện dấu phân cách và chuẩn RFC 4180.
- **Dịch thuật AI thông minh (AI Translation)**:
  - Dịch trực tiếp ô đang chọn (`Ctrl+Shift+T`).
  - Dịch và tự động chèn kết quả vào cột kế bên.
  - Dịch hàng loạt toàn bộ trang tính (Batch Sheet Translation) với thanh tiến trình trực quan.
- **Bộ máy tính toán mạnh mẽ**: Hơn 100+ hàm Excel chuẩn (Toán học, Thống kê, Tài chính, Logic, Tìm kiếm...).

### 📝 Workplace Word
- Soạn thảo tài liệu chuẩn Microsoft Word (`.docx`, `.doc`, `.rtf`, `.txt`).
- Hệ thống Ribbon thanh công cụ chuẩn mực: Trang đầu (Home), Chèn (Insert), Bố trí (Layout), Xem (View).
- Định dạng đoạn văn, kiểu dáng văn bản, căn lề, danh sách chỉ mục và bảng biểu.

### 📽️ Workplace PowerPoint
- Quản lý danh sách trang trình chiếu (Slide Deck), kéo thả và sắp xếp slide.
- Chèn khối hình (Shapes), biểu đồ, hộp văn bản và hiệu ứng chuyển động.

### 🚀 Workplace Launcher & Platform Services
- **Khởi động lũy tiến (Progressive Startup)**: Tối ưu hóa thời gian mở ứng dụng dưới 1 giây.
- **Khôi phục sự cố tự động (Crash Recovery)**: Tự động lưu bản chụp phiên làm việc để khôi phục tài liệu khi xảy ra sự cố đột ngột.
- **Tích hợp sâu vào Windows**: Hỗ trợ mở đúp chuột mở file (`File Associations`), đăng ký menu ngữ cảnh chuột phải và Control Panel Programs & Features.

---

## 🛠️ Công nghệ sử dụng (Tech Stack)

| Thành phần | Công nghệ |
| :--- | :--- |
| **Monorepo Tool** | [Turborepo](https://turbo.build/) + [pnpm](https://pnpm.io/) Workspaces |
| **Desktop Runtime** | [Electron 30](https://www.electronjs.org/) + Node.js 20+ |
| **Frontend Framework** | [React 18](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) |
| **Bundler & Build** | [Vite 5](https://vitejs.dev/) + ESBuild |
| **Styling** | [Tailwind CSS](https://tailwindcss.com/) + Lucide Icons |
| **Packaging** | [electron-builder](https://www.electron.build/) (NSIS Windows Installer) |
| **Testing** | [Vitest](https://vitest.dev/) + Puppeteer |

---

## 📁 Cấu trúc dự án (Monorepo Structure)

```text
OfficeX/
├── apps/
│   ├── desktop/          # Electron Main Process & Preload Bridge
│   ├── launcher/         # Giao diện Workplace Launcher Hub
│   ├── word/             # Giao diện soạn thảo Workplace Word
│   ├── excel/            # Giao diện bảng tính Workplace Excel
│   ├── powerpoint/       # Giao diện trình chiếu Workplace PowerPoint
│   ├── ai/               # Giao diện trợ lý AI Assistant
│   ├── settings/         # Cài đặt cấu hình Suite
│   └── updater/          # Module cập nhật phần mềm tự động
├── packages/
│   ├── spreadsheet-core/ # Engine dữ liệu bảng tính, Workbook & Sheet
│   ├── formula-engine/   # Bộ phân tích cú pháp & tính toán công thức
│   ├── word-commands/    # Hệ thống command & shortcuts cho Word
│   ├── desktop-runtime/  # Shared data store & DI container
│   ├── window-manager/   # Quản lý đa cửa sổ Electron
│   ├── recovery/         # Cơ chế khôi phục trạng thái Crash Recovery
│   └── platform-*/       # Tích hợp Clipboard, Dialogs, Notifications
├── resources/            # Biểu tượng (Icons), mẫu template tài liệu
└── scripts/              # Script đóng gói và kiểm thử tự động
```

---

## 🚀 Hướng dẫn cài đặt & Chạy ứng dụng

### 1. Cài đặt trên Windows (x64)
1. Tải file **`Setup.exe`** từ **GitHub Releases** hoặc tab **Actions → Release Talos Office → Artifacts (`talos-office-windows`)** (hoặc tự đóng gói bằng `scripts/build-installer.ps1 -Target win`).
2. Chạy **`Setup.exe`** → chọn thư mục cài đặt (nếu muốn) → bấm **Install** → **Finish**.
   - Nếu Windows SmartScreen hiện cảnh báo (bộ cài chưa ký số), bấm **More info → Run anyway**.
3. Bộ cài tự tạo shortcut **Talos Office** trên Desktop và Start Menu, đồng thời đăng ký mở đúp file `.docx`, `.xlsx`, `.pptx`, `.csv`, `.rtf`.
4. **Cập nhật & xem phiên bản**: Mở **Talos Office → Cài đặt → Giới thiệu** để xem phiên bản hiện tại và bấm **Cập nhật** nhận bản vá nóng OTA mới nhất mà không cần cài lại `Setup.exe`.

### 2. Cài đặt trên Linux (x64)

#### Cách lấy bộ cài Linux
- **Tải sẵn từ GitHub Actions (nhanh nhất)**:
  1. Mở repo trên GitHub → tab **Actions** → chọn **Release Talos Office** → bấm **Run workflow** (branch `main`).
  2. Chờ ~3–5 phút → tải artifact **`talos-office-linux`** → giải nén sẽ có **`Talos-Office.deb`** và **`Talos-Office.AppImage`**.
- **Hoặc tự build trực tiếp trên máy Linux / WSL2 (Ubuntu)**:
  ```bash
  git clone https://github.com/taductoi1596-stack/OfficeX.git
  cd OfficeX
  pnpm install
  bash scripts/build-linux.sh
  ```
  Hai file đầu ra sẽ nằm trong thư mục `release/`.

#### Cài bằng file `.deb` (Ubuntu / Debian / Linux Mint)
```bash
sudo dpkg -i Talos-Office.deb
sudo apt-get install -f -y
```
- Mở ứng dụng từ menu hoặc gõ lệnh: `talos-office`
- Gỡ cài đặt: `sudo apt remove talos-office -y`

#### Chạy bằng file `.AppImage` (mọi distro Linux)
```bash
chmod +x Talos-Office.AppImage
./Talos-Office.AppImage
```
- Nếu báo lỗi thiếu `libfuse.so.2`:
  ```bash
  # Ubuntu 24.04+
  sudo apt-get update && sudo apt-get install -y libfuse2t64
  # Ubuntu 22.04 / Debian 12
  sudo apt-get update && sudo apt-get install -y libfuse2
  ```
  Hoặc chạy không cần FUSE: `./Talos-Office.AppImage --appimage-extract-and-run`
- Nếu thiếu thư viện đồ họa/âm thanh trên máy Linux tối giản:
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libnspr4 libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 \
    libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 \
    libxrandr2 libgbm1 libasound2t64
  ```
- Nếu chạy trong máy ảo / container hạn chế quyền: thêm cờ `--no-sandbox`.
- **Cập nhật & xem phiên bản**: Mở **Talos Office → Cài đặt → Giới thiệu**.

### 3. Cài đặt trên macOS (Apple Silicon & Intel)

#### Cách lấy bộ cài macOS
- **Tải sẵn từ GitHub Actions (nhanh nhất)**:
  1. Mở repo trên GitHub → tab **Actions** → chọn **Release Talos Office** → bấm **Run workflow** (branch `main`).
  2. Chờ ~4–6 phút → tải artifact **`talos-office-macos`** → giải nén sẽ có:
     - **`Talos-Office-arm64.dmg`** (cho Mac chip Apple Silicon M1 / M2 / M3 / M4)
     - **`Talos-Office-x64.dmg`** (cho Mac chip Intel)
- **Hoặc tự build trực tiếp trên máy Mac**:
  ```bash
  git clone https://github.com/taductoi1596-stack/OfficeX.git
  cd OfficeX
  pnpm install
  bash scripts/build-macos.sh
  ```
  Hai file `.dmg` sẽ nằm trong thư mục `release/`.

#### Các bước cài đặt
1. Mở file `.dmg` đúng với loại chip máy Mac của bạn → kéo **Talos Office** vào thư mục **Applications**.
2. Ở lần mở đầu nếu macOS Gatekeeper báo *"cannot be opened because the developer cannot be verified"* hoặc *"damaged"* (do bản chưa ký Apple Developer ID):
   - **Cách dễ**: Vào **Applications** → chuột phải **Talos Office** → chọn **Open** → bấm **Open**.
   - **Hoặc chạy Terminal 1 lệnh**:
     ```bash
     xattr -cr "/Applications/Talos Office.app"
     ```
3. **Cập nhật & xem phiên bản**: Mở **Talos Office → Cài đặt → Giới thiệu**.

### 4. Cài đặt trên Android
1. Chép file **`Talos-Office.apk`** vào điện thoại (từ thư mục `release/` hoặc tự build bằng `scripts/build-android-apk.ps1`).
2. Mở file APK → cho phép **Cài đặt ứng dụng từ nguồn không xác định** nếu được hỏi → bấm **Cài đặt**.
3. Xem phiên bản hiện tại trong mục **Cài đặt** bên trong ứng dụng.

> **Lưu ý**: Toàn bộ tên bộ cài được giữ gọn không kèm số phiên bản (`Setup.exe`, `Talos-Office-arm64.dmg`, `Talos-Office-x64.dmg`, `Talos-Office.deb`, `Talos-Office.AppImage`, `Talos-Office.apk`). Xem phiên bản mới nhất trực tiếp trong mục **Cài đặt → Giới thiệu** của ứng dụng.

### 5. Phát triển từ mã nguồn (Dành cho lập trình viên)

**Yêu cầu hệ thống:**
- Node.js >= 20.0.0
- pnpm >= 9.0.0

**Các bước cài đặt:**
```bash
# 1. Clone repository về máy
git clone https://github.com/taductoi1596-stack/OfficeX.git
cd OfficeX

# 2. Cài đặt toàn bộ dependencies
pnpm install

# 3. Chạy ở chế độ phát triển (Development)
pnpm run dev

# 4. Build toàn bộ dự án
pnpm run build

# 5. Đóng gói bộ cài
# Windows:
pwsh -File scripts/build-installer.ps1 -Target win
# Linux:
bash scripts/build-linux.sh
# macOS:
bash scripts/build-macos.sh
# Android APK:
pwsh -File scripts/build-android-apk.ps1
```

---

## 📄 Bản quyền (License)

Copyright © 2026 **Workplace Suite**. Phát triển và phân phối bởi team OfficeX.

