# 📋 Even Bulletin Board

**Even G2スマートグラス**から部屋番号とメッセージを選んで、共有の掲示板に投稿できるアプリです。
Webダッシュボードでリアルタイムに確認できます。

---

## どんなアプリ？

ホテルや施設のスタッフが、グラスだけで「Room 101 / 到着」のような状態報告を送信できます。
スマートフォンを取り出す必要がなく、両手が塞がった状況でも素早く連絡できます。

```
グラス操作                          Webダッシュボード
─────────────────                 ─────────────────────────
① 部屋番号を選ぶ                    リアルタイムで投稿が表示
② メッセージを選ぶ          →      Room 101  到着      12:30
③ 送信完了！                        Room 102  退室      12:28
                                    Room 103  準備完了   12:15
```

---

## 機能

| 機能 | 説明 |
|---|---|
| 部屋番号選択 | スクロールで番号を選んでタップ |
| 定型文送信 | よく使うメッセージをリストから選択 |
| 履歴表示 | ダブルタップで最新10件の投稿を表示 |
| Webダッシュボード | ブラウザで投稿一覧をリアルタイム確認 |
| カスタマイズ | 部屋番号・定型文をWeb画面から編集 |

---

## 必要なもの

- [Even Realities G2](https://evenrealities.com) スマートグラス
- Node.js 18以上
- Even Hub アプリ（実機テスト時）または [even-dev](https://github.com/BxNxM/even-dev) シミュレーター

---

## セットアップ

### 1. リポジトリをクローン

```bash
git clone https://github.com/YOUR_USERNAME/even-bulletin-board.git
cd even-bulletin-board
```

### 2. 依存パッケージをインストール

```bash
# フロントエンド
npm install

# バックエンドサーバー
cd server && npm install && cd ..
```

### 3. バックエンドサーバーを起動

```bash
node server/index.js
# ✅ ダッシュボードサーバー起動: http://localhost:3333
```

---

## 開発サーバーで起動（even-dev 環境）

[even-dev](https://github.com/BxNxM/even-dev) リポジトリに組み込んで使う場合：

```bash
# even-dev ルートから
./start-even.sh bulletin-board
```

Vite開発サーバー（ポート5173）とバックエンド（ポート3333）が同時に起動します。

### QRコードで実機テスト

```bash
npx @evenrealities/evenhub-cli qr -i <PCのIPアドレス> -p 5173
```

Even HubアプリでQRコードをスキャンするとグラスにアプリが表示されます。

---

## グラスの操作方法

| 操作 | 動作 |
|---|---|
| スクロール（上下） | リストをナビゲート |
| シングルタップ | 項目を選択・送信 |
| ダブルタップ | 投稿モード ↔ 履歴ビュー の切り替え |

---

## Webダッシュボード

バックエンドサーバー起動後、ブラウザで `http://localhost:3333` を開くと投稿一覧をリアルタイムで確認できます。

### 部屋番号・定型文のカスタマイズ

フロントエンドの **⚙️ 設定** セクションから部屋番号と定型文を自由に編集できます。
変更はグラス接続時に自動的に反映されます。

---

## プロジェクト構成

```
even-bulletin-board/
├── src/
│   └── main.ts          # グラスUI + Webパネルのメインロジック
├── server/
│   └── index.js         # Express バックエンド（API + ダッシュボード）
├── index.html           # エントリーポイント
├── vite.config.ts       # Vite設定（/api/* → localhost:3333 プロキシ）
└── app.json             # Even Hub アプリ定義
```

---

## API

| エンドポイント | メソッド | 説明 |
|---|---|---|
| `/api/post` | POST | メッセージを投稿 |
| `/api/messages` | GET | 投稿一覧を取得 |
| `/api/config` | GET | 部屋番号・定型文を取得 |
| `/api/config` | PUT | 部屋番号・定型文を更新 |

---

## ライセンス

MIT
