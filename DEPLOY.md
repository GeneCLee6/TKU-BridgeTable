# DEPLOY — 部署與管理

平台 **TKU BridgeTable**（淡江橋藝社是平台上的第一個社團）部署在 Cloudflare Workers（免費方案）。Worker 與 repo 的名稱維持 `tku-bridge-table`、不改。前端靜態檔案、API、WebSocket 與資料庫都在同一個 Worker 底下，網址是 `https://tku-bridge-table.genelee-pro.workers.dev`。

這個 Worker 也是姊妹站**淡江橋譜**（TKU BridgeBook，部署在 Vercel）的後端：兩個網站共用同一批帳號，橋譜線上編輯的內容、版本紀錄與 AI 匯入也存在這裡。橋譜的 `vercel.json` 把它的 `/api/*` 轉給這個 Worker（見 ARCHITECTURE.md §5.2）。**Worker 的網址若改變，要同步改橋譜的 `vercel.json` 與 `src/lib/api.ts` 的 `TABLE_SITE`。**

## 1. 第一次部署

需要一個 Cloudflare 帳號（免費）。

```bash
npx wrangler login                  # 開瀏覽器登入 Cloudflare
npx wrangler secret put INVITE_CODE # 設定註冊用的邀請碼（輸入後不會顯示）
npm run deploy                      # 建置並部署
```

部署完成後終端機會印出網址，把網址和邀請碼給社員即可。

> 第一次部署時 Cloudflare 可能要求先在 Dashboard 選一個 `workers.dev` 子網域。

## 2. 自動部署（CI/CD）

PR 合併到 `main` 後，GitHub Actions 會自動：

1. **CI**（`.github/workflows/ci.yml`）：lint → 型別檢查 → 測試 → 建置。
2. **Deploy**（`.github/workflows/deploy.yml`）：CI 通過後，建置並 `wrangler deploy`，再檢查網站是否已經在跑這個 commit（`/api/me` 回 401、`/history` 回 200）。CI 失敗就不會部署。

要啟用，GitHub repo 需要兩個 secret（Settings → Secrets and variables → Actions）：

| Secret | 內容 |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 帳號 ID（Dashboard 右側，或 `npx wrangler whoami`） |
| `CLOUDFLARE_API_TOKEN` | 部署用的 API token，建立方式如下 |

建立 API token：Cloudflare Dashboard → 右上頭像 → **My Profile** → **API Tokens** → **Create Token** → 範本 **Edit Cloudflare Workers** → **Use template** → Account Resources 選你的帳號、Zone Resources 選 **All zones** → **Continue to summary** → **Create Token**，複製產生的 token（只會顯示一次）。

在專案資料夾執行下面這行，貼上 token 後按 Enter（不會顯示在畫面上）：

```bash
gh secret set CLOUDFLARE_API_TOKEN
```

沒有設定這兩個 secret 時，部署步驟會自動略過，不會讓 CI 失敗。要手動重新部署目前的 `main`：GitHub → Actions → Deploy → **Run workflow**，或 `gh workflow run Deploy`。

每次部署都會在 Cloudflare 的版本紀錄留下 commit 編號（`npx wrangler deployments list` 的 Message 欄位）。

## 2.1 PR 預覽與 staging

除了正式站，還有兩種**和正式站完全分開**的環境。它們是不同的 Worker，各有自己的 Durable Object 與資料庫，不會讀寫正式站的帳號與紀錄；邀請碼各自設定，也**不會**有 `ANTHROPIC_API_KEY`（除非你自己幫它設）。

| 環境 | Worker 名稱 | 什麼時候部署 | 資料 |
| --- | --- | --- | --- |
| PR 預覽 | `tku-bridge-table-pr-<PR 號>` | 每個 PR 開啟、每次 push（`.github/workflows/preview.yml`） | 每個 PR 一份，**PR 關閉或合併時連同 Worker 一起刪除** |
| staging | `tku-bridge-table-staging` | `main` 的 CI 通過後自動部署；也可以手動部署任一分支 | 一直保留 |

PR 預覽部署好後，機器人會在 PR 留一則留言貼預覽網址（之後每次 push 更新同一則）。網址是 `https://tku-bridge-table-pr-<號>.<你的子網域>.workers.dev`，staging 是 `https://tku-bridge-table-staging.<你的子網域>.workers.dev`。

**為什麼不用 `wrangler versions upload` 的預覽網址**：版本是同一個 Worker，綁的是同一個 Durable Object，預覽會直接讀寫正式站的資料；而且 Cloudflare 不替有 Durable Object 的 Worker 產生版本預覽網址。所以預覽和 staging 都是獨立的 Worker（`wrangler.jsonc` 的 `env.preview`、`env.staging`），免費方案可以有 100 個 Worker，足夠。

### 要設定的 GitHub secret

除了 §2 的 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`（同一個 token 就有權限建立與刪除預覽 Worker），再加：

| Secret | 給誰用 | 沒設定時 |
| --- | --- | --- |
| `PREVIEW_INVITE_CODE` | 所有 PR 預覽的註冊邀請碼 | 不部署預覽（工作流程顯示提示，不會失敗） |
| `STAGING_INVITE_CODE` | staging 的註冊邀請碼 | 不部署 staging |
| `SEED_PASSWORD` | 測試帳號的密碼（預覽與 staging 共用，至少 12 個字，不能是常見密碼，也不能包含 `admin` 或測試帳號的名稱） | 不建立測試帳號，第一個註冊的人就是管理員 |

在專案資料夾逐一執行（貼上值後按 Enter，不會顯示在畫面上），邀請碼請不要和正式站相同：

```bash
gh secret set PREVIEW_INVITE_CODE
gh secret set STAGING_INVITE_CODE
gh secret set SEED_PASSWORD
```

從 fork 來的 PR 與 Dependabot 的 PR 拿不到 secret，一律不部署預覽（這是 GitHub 的規則，也是刻意的：外人的程式碼不能拿到 Cloudflare 金鑰）。

### 測試資料

設了 `SEED_PASSWORD` 時，每次部署後會自動執行種子指令，建立（已經有的就略過）：

- `admin`：管理員（空的網站第一個帳號）
- `tester1`–`tester8`：已核准的社員
- `applicant1`：一筆等待核准的申請

密碼都是 `SEED_PASSWORD`。也可以自己對 staging、預覽或本機執行（指令會拒絕正式站）：

```bash
SEED_PASSWORD=... SEED_INVITE_CODE=... npm run seed -- --url https://tku-bridge-table-staging.<子網域>.workers.dev
```

若在管理頁改了那個環境的邀請碼，種子會失敗（部署不受影響），把 `SEED_INVITE_CODE` 換成新的再手動執行即可。種子失敗時 PR 留言會寫「測試帳號建立失敗」並附 log 連結；工作流程本身仍是綠的（預覽還能用，不擋 PR），所以要看留言。

**種子與兩步驟登入**（§4.15）：管理員沒開兩步驟登入就不能呼叫管理 API，Worker 沒有替腳本開的例外。種子（與負載測試，`scripts/admin-access.ts`）走公開 API，跟人在「我的帳號」做的一樣：

1. 用密碼登入 `admin`，開啟兩步驟登入，自己算驗證碼（`worker/totp.ts`）。
2. 新增社員。
3. 用備用碼**關掉**兩步驟登入（失敗時也會關）。

所以密鑰與備用碼只在那個程序的記憶體裡，用完就作廢，不會進 log、留言或 secret。結果：**`admin` 用密碼就能登入，但要用管理功能時要自己在「我的帳號」開啟**（這個帳號的驗證器是你自己的），一般社員的功能不受影響。

| `admin` 的狀態 | 重跑時 |
| --- | --- |
| 沒開（平常） | 再開、再關一次；已經有的帳號略過。這一刻會登出 `admin` 其他裝置的登入 |
| 有人自己開了，測試帳號都在 | 不動它、不算失敗，留言會寫 `admin` 開著兩步驟登入 |
| 有人自己開了，測試帳號不齊 | 種子失敗。設 `SEED_TOTP_SECRET`（那個人驗證 App 的金鑰）手動重跑；只在自己的終端機用，不要放進 repo 或 workflow |

種子執行到一半被取消（同一個 PR 很快又 push）時，`admin` 可能留在「開著、但密鑰已經不見」的狀態。這時關掉 PR 再打開（預覽會連資料一起重建）；staging 沒有這個按鈕，用 §4.15「最後手段」的權杖清掉，第 2、4 步加 `--env staging`。

### 手動部署某個分支到 staging

GitHub → Actions → Staging → **Run workflow**，在 `ref` 填分支名稱（或 `gh workflow run Staging -f ref=<分支>`）。下一次合併到 `main` 時，staging 會換回 `main`。適合在合併前用真的 Cloudflare 試有風險的改動（例如 Durable Object 拆分、migration）。

### 需要 AI 匯入時

預覽與 staging 預設沒有 Claude API 金鑰，匯入頁會顯示尚未設定。真的要測時，只對那個 Worker 設定（會用到你的 API 額度）：

```bash
npx wrangler secret put ANTHROPIC_API_KEY --name tku-bridge-table-staging
```

### 新增 Durable Object 或其他綁定時

`wrangler.jsonc` 最上層的 `durable_objects`、`vars` 等綁定**不會**被環境繼承：在最上層加了綁定，`env.staging` 與 `env.preview` 也要各加一份；`migrations` 只寫在最上層，三個環境共用。例外是只屬於正式站的東西：R2 bucket `BACKUPS` 不加到環境裡，環境的 `triggers.crons` 設成空的（§4.4）。D1（§4.5）每個環境用**自己的**資料庫：正式站與 staging 的 `database_id` 不同，PR 預覽沒有 D1（一個資料庫會被所有預覽共用）。

### 手動清理

PR 關閉時預覽會自動刪除。若有漏掉的（例如當時還沒設定 secret），在 Cloudflare Dashboard → Workers & Pages 刪除 `tku-bridge-table-pr-<號>`，或執行 `npx wrangler delete --name tku-bridge-table-pr-<號>`。刪除 Worker 會一併刪除它的 Durable Object 資料。**不要刪 `tku-bridge-table`（正式站）。**

## 3. 設定

| 設定 | 位置 | 預設 | 說明 |
| --- | --- | --- | --- |
| `MAX_USERS` | `wrangler.jsonc` 的 `vars` | `10` | 帳號上限，改完重新部署 |
| `INVITE_CODE` | `wrangler secret put INVITE_CODE` | 無 | 註冊與「忘記密碼」申請時必須輸入；沒設定時任何人都能送出申請 |
| `ANTHROPIC_API_KEY` | `wrangler secret put ANTHROPIC_API_KEY` | 無 | 淡江橋譜「匯入檔案」用的 Claude API 金鑰；沒設定時匯入頁會說明尚未設定，其他功能不受影響 |
| `IMPORT_MODEL` | `wrangler.jsonc` 的 `vars` | `claude-opus-5-5` | 匯入用的模型，通常不用改 |
| `EDGE_AUTH_SECRET` | `wrangler secret put EDGE_AUTH_SECRET` | 無 | 簽邊緣通行證（§4.5）；沒設定時不發通行證，Worker 什麼都問社團 |
| `SEEN_SALT` | `wrangler secret put SEEN_SALT` | 無 | 防作弊報表的網路雜湊用的鹽（§4.12，至少 16 字，建議 32 bytes 隨機）；沒設定時不記網路、只比對同一個瀏覽器，報表上會說明 |
| `TURNSTILE_SITE_KEY` | `wrangler.jsonc` 的 `vars` 或 `--var` | 無 | 申請加入的 Cloudflare Turnstile（§4.13）：site key，公開的 |
| `TURNSTILE_SECRET_KEY` | `wrangler secret put TURNSTILE_SECRET_KEY` | 無 | Turnstile 的 secret key；**兩個都設才開**，少一個就不顯示、不驗證 |
| `EDGE_AUTH` | `wrangler.jsonc` 的 `vars` 或 `--var` | 開 | `off` 關掉通行證（§4.5） |
| `HISTORY_D1` | `wrangler.jsonc` 的 `vars` 或 `--var` | 開 | `off` 讓紀錄頁改回社團回答、停止寫 D1（§4.5）；沒有 `HISTORY` binding（PR 預覽）時本來就沒有 |
| `SYSTEM_PROFILE_ID` | `wrangler.jsonc` 的 `vars` 或 `--var` | `club` | TKB 用淡江制度時，叫品帶哪個制度集的橋館文字（ROBOT.md「橋館的文字跟著叫品」）；那個制度集要先在橋館差異報告頁同步過 |
| `BOOK_SEED_TOKEN` | `wrangler secret put BOOK_SEED_TOKEN` | 無 | 橋館寫入內建特約用的權杖（§4.9，至少 32 字）；沒設定時只有管理員登入後能寫 |
| `BOOK_EXPORT_TOKEN` | `wrangler secret put BOOK_EXPORT_TOKEN` | 無 | 橋館排程備份讀全部特約用的權杖（§4.10，至少 32 字，只能讀 `GET /api/book/export`）；沒設定時只有管理員登入後能匯出 |
| `TWO_FACTOR_RESET_TOKEN` | `wrangler secret put TWO_FACTOR_RESET_TOKEN` | **無（平常不要設）** | 只有一位管理員又遺失手機與備用碼時的最後手段（§4.15，至少 32 字隨機）：設了才有 `POST /api/ops/two-factor-reset`，**用完立刻 `wrangler secret delete`** |
| `RESEND_API_KEY` | `wrangler secret put RESEND_API_KEY` | 無 | 寄 Email 驗證信與重設密碼信（§4.14）；跟 `MAIL_FROM` 兩個都設才打開，沒設定時沒有 Email 功能 |
| `MAIL_FROM` | `wrangler.jsonc` 的 `vars` 或 secret | 無 | 寄件人，要是 Resend 驗證過的網域上的地址（§4.14） |
| `GOOGLE_CLIENT_ID` | `wrangler secret put GOOGLE_CLIENT_ID` | 無 | Google 登入（§4.16）：Google Cloud 的 OAuth 用戶端 ID |
| `GOOGLE_CLIENT_SECRET` | `wrangler secret put GOOGLE_CLIENT_SECRET` | 無 | 那個用戶端的密鑰；**兩個都設才開**，PR 預覽不設（預覽站沒有 Google 登入） |
| `VAPID_PUBLIC_KEY` | `wrangler secret put VAPID_PUBLIC_KEY` | 無 | PWA 推播（§4.17）：`npm run vapid` 產生的公鑰（公開的，瀏覽器訂閱時要用；放 secret 只是跟私鑰放一起） |
| `VAPID_PRIVATE_KEY` | `wrangler secret put VAPID_PRIVATE_KEY` | 無 | 同一對的私鑰，**只放 secret** |
| `VAPID_SUBJECT` | `wrangler secret put VAPID_SUBJECT` | 無 | 推播服務聯絡得到的人：`mailto:` 開頭的 Email 或 `https:` 網址；**三個都設才開**，PR 預覽不設（預覽站沒有推播） |
| `LINE_CHANNEL_ID` | `wrangler secret put LINE_CHANNEL_ID` | 無 | LINE 登入（§4.18）：LINE Developers 的 LINE Login channel 的 Channel ID |
| `LINE_CHANNEL_SECRET` | `wrangler secret put LINE_CHANNEL_SECRET` | 無 | 那個 channel 的 Channel secret（也用來驗 ID token 的簽章）；**兩個都設才開**，PR 預覽不設 |
| `PLATFORM_OWNER` | `wrangler secret put PLATFORM_OWNER` | 無 | 平台管理員（§4.20）：社長的**淡江帳號 user id**，那個帳號要是管理員並開了兩步驟登入；沒設定時沒有平台後台、不開放申請新社團 |
| `CLUBS` | `wrangler.jsonc` 的 `vars` | 無 | **只給開發與 staging**（§4.19）：不經平台名冊就服務的社團代號；正式社團走申請與核准（§4.20） |
| `ANTHROPIC_BASE_URL` | `.dev.vars` | 無 | 只給測試或 API 閘道用（本機可以指向假的 API），正式環境不要設定 |

本機開發的值放在 `.dev.vars`（從 `.dev.vars.example` 複製，不會 commit）。

## 4. 管理員與管理頁

**第一個註冊的帳號就是管理員**，直接登入；之後每個人註冊都是送出「申請」，要等管理員核准才能登入（在淡江牌桌或淡江橋譜申請都一樣）。有申請在等時，頁首的「管理」旁會出現紅色數字。管理頁可以：

| 工作 | 做法 |
| --- | --- |
| 核准註冊 | 「待審核的申請」→「核准」或「拒絕」。申請人可以填自我介紹（例如姓名、系級），方便確認是社員；拒絕後那個帳號名稱可以重新申請 |
| 開橋譜權限 | 社員列表的「橋譜權限」：**線上編輯**（在淡江橋譜修改、新增特約）、**匯入檔案**（用 AI 把 Word／PDF 整理成特約，會用到 API 額度）。管理員自動擁有全部權限 |
| 社員忘記密碼 | 社員在登入頁按「忘記密碼？」，輸入帳號和邀請碼送出申請；管理員會收到通知，社員列表那一列顯示「申請重設密碼」。**先確認是本人**（例如當面、或用你知道是他的 LINE 問一聲），再按「核准重設」：畫面會顯示一組重設代碼（例如 `ABCDE-FGH23`，只顯示這一次、3 天內有效），當面或私訊交給他；他在登入頁按「輸入重設代碼」，填代碼和新密碼就好，所有裝置的登入會被登出，社員列表會顯示「自行重設密碼」的時間。不是本人申請的就按「拒絕重設」。也可以直接在社員列表 →「重設密碼」替他設一個 |
| 管理員忘記密碼 | 為了安全，管理員帳號不能用「忘記密碼」的核准流程。有 Email 功能（§4.14）時，先在「我的帳號」綁定並驗證 Email，忘記密碼就用登入頁的 Email 重設（之後仍要兩步驟登入的驗證碼）；有第二位管理員時也可以請他重設 |
| 兩步驟登入（`e11-t31`） | **管理員一定要開**（社長 2026-11-02）：沒開的管理員能登入，但管理頁只會顯示「請先開啟兩步驟登入」，所有管理功能（含淡江橋館的）都會被伺服器擋下。到「我的帳號」→「兩步驟登入」開啟（§4.15）。手機和備用碼都不見時：有另一位管理員就請他在社員列表那一列的「⋯」→「關閉兩步驟登入」；**只有一位管理員**時由網站擁有者照 §4.15 的「最後手段」處理 |
| 新增社員 | 「新增社員」輸入帳號密碼（不需要邀請碼也不用審核，仍受人數上限限制） |
| 釋出名額 | 「刪除」不用的帳號；他的牌局紀錄會保留 |
| 多一位管理員 | 「設為管理員」；至少要保留一位，不能取消自己 |
| 改人數上限或邀請碼 | 「社團設定」；存在資料庫，優先於 `wrangler.jsonc` 與 secret 的設定 |
| 卡住的牌桌 | 「牌桌」→「關閉」 |

社員自己可以在頁首名字 →「我的帳號」修改密碼與顯示設定。

> 「忘記密碼」要管理員核准（`e1-t36`）：知道邀請碼的人可以用任何帳號名稱送出申請，但只有拿到管理員給的重設代碼的人才能設新密碼。**代碼一定要交給確認過的本人**，不要回給「剛剛申請的那個人」就好。Email 重設排在全台灣橋手清單的最後（`e1-t30`）。

## 4.0 日誌、健康檢查與速率限制

- **日誌**：Cloudflare Dashboard → Workers & Pages → `tku-bridge-table` → Logs（`wrangler.jsonc` 已開 `observability`），或本機 `npx wrangler tail`。每行是一個 JSON 事件（`ARCHITECTURE.md` §5.6）：用 `event` 篩選，`action`／`http` 看動作與耗時、`code` 看錯誤代碼、`level = error` 看伺服器的例外（`crash`）與瀏覽器回報的錯誤（`clientError`）
- **健康檢查**：`https://<網域>/api/health` 回 `{"ok":true,...}` 表示 Worker 與資料都正常，可以接外部監控；裡面的 `metrics`、`alerts` 是最近一小時的指標與告警（§4.7）
- **速率限制**：密碼錯太多次（同一 IP 對同一帳號 5 次，或同一 IP 20 次）要等 15 分鐘；社員說「登不進去、說密碼錯誤太多次」時，等 15 分鐘或換網路即可，管理員也可以直接重設他的密碼。打牌動作每秒超過 10 個、聊天每 2 秒超過 1 句會被擋下並提示（社團的連線與每一桌的連線各算各的）

## 4.1 部署順序（與淡江橋譜一起改版時）

橋譜的新功能（登入、線上編輯、匯入）要呼叫這個 Worker 的新 API，所以**先部署淡江牌桌，再合併橋譜**。Worker 部署後，舊版的橋譜照常運作（它還沒用到這些 API）。

AI 匯入的費用：每次分析用 `claude-opus-5-5`，一份幾頁的講義約 US$0.3，整本舊講義約 US$1.5–2（依輸出長度而定）。帳單在你自己的 Anthropic 帳號。

## 4.2 資料存在哪

所有資料（帳號、待審核的申請、密碼雜湊、牌桌、牌局紀錄、淡江橋譜的線上內容與版本紀錄）都在 Cloudflare 上這個 Worker 的 Durable Object（SQLite 儲存），不在你的電腦或 GitHub。帳號、頭像、淡江橋譜、牌局與活動每天另外備份到 R2（§4.4）。紀錄索引另有一份副本在 D1（`tku-bridge-history`，§4.5），只給紀錄頁讀，隨時可以從社團的紀錄重建。密碼只存 PBKDF2 雜湊，管理員也看不到原文。需要直接查看時：Cloudflare Dashboard → Workers & Pages → `tku-bridge-table` → Durable Objects。

## 4.3 每桌一個 Durable Object（H1b，`e11-t17`）

從這一版起，每張牌桌在自己的 Durable Object（`TableObject`）裡跑，社團的物件（`Club`）只留牌桌目錄（`ARCHITECTURE.md` §5.10）。`wrangler.jsonc` 多了 `TABLE` binding 與 migration `v2`（`new_sqlite_classes: ["TableObject"]`）；staging 與 PR 預覽的 `env` 也各加了 `TABLE` binding（binding 不會繼承，migration 共用）。

**部署步驟**（照一般流程，不需要手動執行 migration）：

1. 挑沒有人在打牌的時候合併 PR（打到一半也不會遺失，但每個人都會斷線重連一次）。合併後 CI 綠了自動部署；手動部署是 `npm run deploy`。`wrangler deploy` 會順便套用 migration `v2`。
2. 部署完，社團的物件第一次載入時把舊的 `table:<id>` 一桌一桌搬進各自的物件（`meta:schema` 3 → 4），寫 `tabledir:<id>`、刪 `table:<id>`。中途被回收或某一桌失敗都沒關係：留在 `table:` 的下次（失敗的 60 秒後）再搬，重做不會重複。
3. 檢查：
   - `https://<網域>/api/health` 回 `{"ok":true,...}`，`tables` 是目前的桌數。
   - `npx wrangler tail` 或 Dashboard 的 Logs 搜尋 `tablesMoved`：應該看到 `{"event":"tablesMoved","to":"objects","moved":N,"failed":0}`（沒有舊牌桌就不會有這一行）；`failed` 不是 0 時看同一時間的 `crash`（`where: "moveTablesOut"`）。
   - Dashboard → Workers & Pages → `tku-bridge-table` → Durable Objects 應該多了 `TableObject`。
   - 開一桌、放三個機器人打一副：瀏覽器開發者工具的 Network → WS 會有 `/ws` 與 `/ws/table/<桌 id>` 兩條連線；打完那副出現在紀錄裡。
4. **部署前就開著的分頁請重新整理**：舊的頁面只有 `/ws` 一條連線，它的牌桌動作社團會轉給牌桌（照樣能叫牌出牌），但收不到牌桌的畫面更新。

**出問題時（切回去）**：Durable Object 的 migration 部署後就不能撤銷，`wrangler rollback` 回 v2 之前的版本可能被 Cloudflare 拒絕，舊程式也看不到已經搬進 `TableObject` 的牌桌。所以這一版內建開關：

```bash
npx wrangler deploy --var TABLE_OBJECTS:off   # 牌桌搬回社團的物件，其他不變
```

社團的物件重新載入時，把每一桌從它的 `TableObject` 拿回來（那一桌先停住，不再存檔、推送或讓機器人出牌），存回 `table:<id>`、清掉那個物件、刪 `tabledir:<id>`，`meta:schema` 回到 3，之後的行為和 H1a 一樣（瀏覽器連 `/ws/table/<id>` 會被拒絕，自動改走 `/ws`）。要一直維持關閉，就把 `"TABLE_OBJECTS": "off"` 加進 `wrangler.jsonc` 的 `vars` 開 PR（否則下一次 CI 部署會再打開）；拿掉這個值再部署，牌桌會再搬出去。**不要**刪掉 `TableObject` 類別或 migration `v2`：Cloudflare 會拒絕部署，要刪得另外加一個 `deleted_classes` 的 migration（會連資料一起刪）。

## 4.4 每日備份與還原（淡江橋譜 e10-t08、e11-t12）

每天台灣時間 03:00（`wrangler.jsonc` 的 `triggers.crons`：`0 19 * * *` UTC），Worker 把社團的資料匯出到 R2 bucket `tku-bridge-backups`（其他社團在 `clubs/<id>/` 底下，互相碰不到）。程式在 `worker/backup.ts`（範圍與理由）、`worker/backup-steps.ts`（分步）。一次備份有三種物件：

| 物件 | 內容 | 怎麼寫 | 保留 | 還原 |
| --- | --- | --- | --- | --- |
| `daily/<台灣日期>.jsonl` | 核心：帳號、頭像、好友與封鎖、淡江橋譜、論壇 | 一個請求一次寫完（同一個時間點） | 30 天；最新一份永遠保留 | **回到那一天**：之後新增的刪掉 |
| `activity/<日期>/<段>.jsonl`（第 4 版起） | 牌局以外的活動：挑戰、隊制賽、比賽、積分、私訊、收藏…… | 一個 alarm 一段，約 60 KB | 跟著那天的 `daily` | **只補缺的**，已經有的不動 |
| `games/<序號>.jsonl`（第 4 版起） | 牌局紀錄（`board:`），增量的 log，不分天 | 一個 alarm 一個物件，20 副 | 見「牌局為什麼不每天全寫」 | **只補缺的**，與選哪一天無關 |

- **核心的範圍**：key 開頭是下面這些的全部資料：
  - 淡江橋譜：`book`（線上特約、`bookpart:` 分段、版本紀錄、分類、匯入草稿）、`profile`（制度集）、`article`（文章）、`team:`／`pair:`／`userteam:`／`userpair:`（隊伍與搭檔）。
  - 帳號（兩站共用）：`user:`（帳號、密碼雜湊、權限、頭像版本）、`app:`（等待核准的註冊申請）、`avatar:`（頭像圖片）。帳號與頭像在同一份備份、同一個時間點匯出，還原後每個人的頭像版本一定對得上圖片。
  - 好友與封鎖（2026-11-04 起，社長）：`friend:`、`block:`，和帳號同一個時間點匯出。當初（#152，2026-10-27）只備份帳號、沒寫為什麼不含好友與封鎖；那天好友功能剛隱藏，名單沒人在用。2026-11-03 重新開放後，封鎖是社員保護自己的設定，還原後消失等於默默解除封鎖，所以一起備份。
  - 淡江橋館的討論區（2026-10-30 起）：Durable Object SQLite 的五張表 `forum_boards`、`forum_posts`、`forum_comments`、`forum_reactions`、`forum_reports`（看板、貼文、留言、反應、檢舉）。圖片本身在 R2 `bridgebook-files`，不在備份裡（R2 不會跟著還原而消失），備份只有圖片的擁有者紀錄 `file:meta:`。討論區的文字不大：一篇貼文最多幾 KB，一千篇加留言約幾 MB，每天一份、留 30 天仍遠低於 R2 免費的 10 GB；日誌的 `bytes` 可以看實際大小。
- **活動的範圍**（`ACTIVITY_PREFIXES`、`ACTIVITY_TABLES`，2026-11-07 起）：
  - Key：精選 `featured:`、比賽公告 `tourn:`、多隊賽 `teamev:`／`teamevdeal:`、雙人賽與個人賽 `pairsev:`、裁判紀錄 `referee:`、審計 `audit:`、待處理註記 `pendingmeta:`／`pendingdone:`、練習設定與自己的牌組 `practicePresets:`／`practiceOwnDeals:`、練習成績與學習進度 `quizlog:`／`pathprogress:`／`reading:`，以及 `meta:points`（積分規則）、`meta:weekly`、`meta:daily`、`meta:features`、`meta:events`、`meta:matches`。
  - SQL 表：收藏 `favorites`、`favorite_tags`；分享 `board_shares`；挑戰 `challenges`、`challenge_players`、`challenge_results`、`challenge_comments`、`challenge_settled`、`event_homes`；隊制賽 `matches`、`match_seats`、`match_boards`、`match_chat`、`match_settled`、`match_homes`；私訊 `direct_threads`、`direct_messages`；積分與評分 `ranked_events`、`points_entries`、`points_adjustments`、`ratings`、`rating_history`；謎題 `puzzle_publications`、`puzzle_progress`。
- **牌局**：`board:`。裁定在紀錄裡（`BoardRecord.ruling`），匯入的牌局也是 `board:`（`mode: 'imported'`）。
- **不在任何物件裡**（`tests/worker/backup-steps.test.ts` 檢查每張 SQL 表都有歸屬，新增的表要先決定）：
  - 可以重建：`hist:`、`uhist:`、SQL `boards_index`、`board_players`、`board_rulings`（還原牌局時從紀錄寫回）、D1 副本與它的 `replq:`、`meta:replica`。
  - 留著沒意義或會出錯：`session:`（還原後大家重新登入）、`google:`、`line:`、`file:ticket:`、`file:day:`、`file:usage`、`meta:registrations`、`meta:clubApplications`、`meta:metrics`、`meta:backfill`、`meta:banner`、`partnerBid:sweep`。
  - 進行中、有自己生命週期的：`table:`、`tabledir:`、`meta:schema`；每桌與每場比賽自己的 Durable Object 不在備份裡（打完的牌已經交給社團）。
  - 看過就算、綁裝置或短期的個資：`notif:`（每人最多 500 則）、`push:`（推播要重新開啟）、`seen:`（90 天）、`importPurge:`。
  - 另有決定：`meta:settings`（邀請碼與人數上限：沒有時用 `wrangler.jsonc` 的值，而且還原不該把換掉的邀請碼帶回來；遺失的話在管理頁重新設定）、`meta:club`（平台的紀錄，§4.20）。
  - 練習與統計：`partner_bid_*`（會到期的練習，還原時只刪掉帳號已不存在的）、`match_watchers`、`support_reports`（短期的營運資料，ARCHITECTURE.md §1「客服回報」）、淡江橋館的錯誤回報與匿名使用統計（`book_errors`、`book_metrics`、`book_visitors`、`book_telemetry_settings`，ARCHITECTURE.md §5.15：可以重新累積，還原時也不動）、牌桌的匿名使用情況（`product_metrics`、`product_retention`、`product_seen`、`product_salts`，§5.27，同樣不動）。
- **格式**：JSON Lines。`daily` 第一行是 `{"format":"tku-bridge-backup","version":4,"createdAt":…,"prefixes":[…],"keys":N,"tables":[…],"rows":M,"boards":當時的牌局數}`，之後每個 key 一行 `{"k":"<key>","v":<值>}`，key 之後是 SQL 表的每一列 `{"t":"forum_posts","r":{欄位: 值}}`（照寫入的順序），值與 Durable Object 裡存的一樣；只有位元組（頭像圖片的 `Uint8Array`）寫成 `{"$bytes":"<base64>"}`，讀回來時還原成位元組（剛好叫 `$bytes` 的欄位名稱會多加一個 `$` 跳脫，讀回來一樣）。舊的 `version: 1` 備份（只有淡江橋譜）照樣可以還原，而且只還原它自己的範圍（`prefixes`），不會動到帳號；`version: 1`、`2` 沒有 SQL 表，還原時討論區不動；`version: 1`～`3` 只有核心，還原時不讀 `activity/` 與 `games/`。`activity` 第一行 `{"format":…,"kind":"activity","part":n,"lines":N,"last":是否最後一段}`，之後同樣是 `{"k",…}`、`{"t",…}`。`games` 第一行 `{"format":…,"kind":"outbox"|"sweep","seq":n,"boards":M,"lines":N}`，之後每行 `{"b":紀錄}` 或 `{"x":"<牌局 id>"}`（這副已刪除）。
- **只有正式站**：staging 與 PR 預覽（§2.1）沒有 `BACKUPS` binding、cron 也關掉（`wrangler.jsonc` 的 `env.*.triggers`），不會寫到正式站的 bucket；在那裡呼叫管理 API 會回 503（`backupUnavailable`）。
- **日誌**：每次備份記一筆 `event = backup`（`ok`、`name`、`keys`、`rows`（SQL 表的列數）、`bytes`、`deleted`；失敗時 `error`）。之後的步驟帶 `step`：`activity`（`parts`）、`sweep`（`objects`、`boards`）、`restore`（`rows`、`boards`）、`step`（某一步失敗，`error`，30 秒起倍增、最多 10 分鐘後重試）。

### 牌局為什麼不每天全寫（2026-11-07 決定，`e11-t12`）

限制：免費方案，每次請求 10 ms CPU，R2 免費 10 GB、備份留 30 天。量到的數字（本機 Node，負載不輕，只當上限看，**沒有在 Cloudflare 上量過**）：一副 52 張打完的紀錄連動作事件約 **6.5 KB**（只叫牌就 pass 掉的約 1.4 KB）；50 副 JSON 序列化約 11 ms、解析約 17 ms、寫回（紀錄、摘要、索引）每副約 2 ms；300 列 SQL 寫回約 30 ms（測試的 SQLite 每次都重新 prepare）。

| 牌局數 | 每天全寫 30 份 | 現在的 log（最多三輪） | 每輪物件數／時間 |
| --- | --- | --- | --- |
| 1 萬副 | 2 GB | 0.2 GB | 500 個／8 分鐘 |
| 5 萬副 | **9.8 GB，放不下** | 1 GB | 2,500 個／42 分鐘 |
| 10 萬副 | 20 GB | 2 GB | 5,000 個／83 分鐘 |

所以：

- **增量**：每副寫入或刪除時進 outbox（`bakq:<id>`，每副多 2 列寫入），每天備份時一次 20 副寫成一個物件（約 130 KB，序列化約 4 ms），一個 alarm 一個物件。紀錄不是真的不可變（裁定、`revealAt` 提前會重寫），所以同一副可能出現好幾次，序號大的算數；刪除寫 `x`。
- **每 14 天掃一輪**（`SWEEP_EVERY_DAYS`）：把全部 `board:` 再寫一輪，寫完刪掉比前一輪更舊的物件。第一輪就是把上線前的舊牌局帶進來，也讓 log 不會無限長、已刪除的牌（帳號刪除時匯入的牌）**約 30 天內**從 R2 消失，和其他備份的 30 天一致。R2 裡最多有三輪（兩輪完成的＋一輪寫到一半）。
- **安全閥**：只刪這個物件自己編號過的物件，所以物件資料全失之後，舊的 log 不會被自動清掉；一輪掃到的牌局少於前一輪的一半時也不刪，日誌記一筆 `ok: false`（`older objects kept`）。
- **活動**：一段約 60 KB，每段讀 50 個 key 或 100 列，用主鍵接續（不用 OFFSET：讀過的列也算額度）。各段之間差幾秒，不是嚴格的同一刻；還原只補缺的，對得上就好。

額度（以 5 萬副、每天 300 副估）：R2 約 1 GB 牌局＋活動（目前幾十 KB，私訊十萬則加其他約 40 MB／天，× 30 ＝ 1.2 GB 是上限估計）＋核心（目前 0.6 MB；三百位社員每人都有頭像約 25 MB，× 30 ＝ 0.8 GB），合計約 **3 GB，放得下**。R2 Class A 每輪 2,500 次、每月約 6,000 次，遠低於 100 萬。Durable Object 掃一輪多 2,500 次 alarm、讀 5 萬列、寫 2,500 列（狀態），都遠低於每天 10 萬次請求、500 萬列讀、10 萬列寫。**放不下的時候**：大約 48 萬副（一副三份 19.5 KB）才碰到 10 GB，那時先把 log 用 gzip 壓（文字約 5 倍）或改留一輪；Durable Object 的 5 GB（所有社團合計，約 55 萬副）也差不多同時到，到時要一起處理。

核心還是一個請求寫完：頭像多的時候（§5）可能超過 10 ms。Durable Object 目前沒有被這個限制擋（PBKDF2 一次就 12 ms，§5），但沒有保證，社員破百、`bytes` 破 10 MB 時要把頭像也搬去分段。

### 第一次啟用（部署這個版本**之前**）

R2 bucket 不存在時 `wrangler deploy` 會失敗，而 PR 合併到 `main` 就會自動部署，所以**先建 bucket 再合併**：

1. Cloudflare Dashboard → R2：第一次使用要先啟用 R2（免費額度 10 GB；Cloudflare 可能要求綁定付款方式，免費額度內不收費）。
2. 在專案資料夾：

   ```bash
   npx wrangler r2 bucket create tku-bridge-backups
   npx wrangler r2 bucket list         # 確認有 tku-bridge-backups
   ```

3. 合併、部署後：Dashboard → Workers & Pages → `tku-bridge-table` → Settings → Triggers，確認 Cron Triggers 有 `0 19 * * *`。
4. 不等到半夜，先手動備份一次（見下面的管理 API），確認 R2 裡出現當天的檔案。

### 管理 API（只有管理員）

先用管理員帳號登入淡江牌桌，在瀏覽器的開發者工具 Console（同一個網域，cookie 會自動帶上）執行：

```js
const call = (method, path, body) =>
  fetch('/api/admin' + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then((r) => r.json())

await call('GET', '/backups')                     // 列出備份（新的在前）與保留天數
await call('POST', '/backups')                    // 立刻備份一次（同一天再跑會覆蓋當天的檔）
await call('POST', '/backups/restore', { name: 'daily/2026-10-25.jsonl' })   // 預演：只回報會寫入幾筆、刪除幾筆
await call('POST', '/backups/restore', { name: 'daily/2026-10-25.jsonl', dryRun: false, confirm: 'daily/2026-10-25.jsonl' })  // 真的還原
```

沒有綁定 bucket 時這些 API 回 503（`backupUnavailable`）。

### 還原

還原分兩部分：**核心**在那個請求裡做完，**回到備份當天**；活動與牌局之後由 alarm 一步一步做（`version: 4` 才有），**只補缺的**。進度看 `GET /backups` 的 `steps`。

核心還原後，**備份範圍內**（那份備份標頭的 `prefixes` 與 `tables`）的資料變回備份當時的樣子：備份之後新增的特約、版本紀錄、草稿都會被刪掉。

**活動與牌局為什麼只補缺的**：

- **進行中的牌桌與比賽不會壞**：`table:`、`tabledir:` 不在備份裡；挑戰、隊制賽、積分帳本已經有的列一律不動（`INSERT OR IGNORE`），key 已經有的不寫。所以健康的社團還原幾乎什麼都不寫，也不重啟。
- **還原到舊時間點時，備份之後才打的牌局會留著**：牌局是發生過的事，不跟著帳號倒帶。不論選哪一天，log 都從最新的物件往回讀，同一副第一個看到的版本算數（`x` 標記的不回來）。紀錄裡的玩家名字照舊；備份之後才註冊、被這次還原刪掉的帳號，名字還在那些牌局上，只是沒有帳號了（同刪除帳號）。
- **操作失誤的極限**：只補缺的，所以救得回被刪掉的列，救不回**改錯**的列（例如裁定錯了、積分調整錯了），那要照常用裁定與調整改回來。之後刪掉的東西（取消的收藏、刪掉的練習設定）還原後會回來。
- **整個物件遺失時**：先讓牌局以外的回來（活動），然後物件重新啟動一次（`ctx.abort`，每個服務從儲存重新讀，和被回收一樣），牌局再從新到舊補回來，所以最近的牌最先看得到。牌局的索引（`boards_index`、`board_players`、`board_rulings`、`hist:`、`uhist:`）從紀錄寫回；已刪除帳號的 `uhist:` 不寫。D1 副本：補回來的每副走 outbox 進 D1，最後翻一次 D1 的 `board_id`，把社團沒有紀錄的（備份之後才打、物件遺失時沒救回來的）拿掉。
- **寫入額度**：還原一天最多寫 6.3 萬列（`RESTORE_ROWS_PER_DAY`），一副約 21 列，所以**一天約 3,000 副**，超過就等下一個 UTC 日接著做（其他 3.7 萬列留給社團繼續運作，免費方案超過 10 萬列之後所有寫入都會失敗）。**3 萬副要 10 天**，新的先回來。D1 一副約 14 列，一天 4.2 萬列，也在額度內。健康的社團沒有要寫的，不受影響。
- **中斷**：每一步之後才記進度，物件被回收、R2 失敗都從記下的地方重來；同一副寫兩次結果一樣。

`version: 3` 的備份也把**討論區**還原到那一天：五張表先清空、再寫回備份的列（同一個 transaction，失敗就全部不變）；備份之後的貼文、留言、反應、檢舉都會消失，改過的看板名稱回到那天。寫入前先檢查每張表與欄位現在都還在，對不上就整個拒絕（`badBackup`），帳號與特約也不會動。備份之後上傳的討論區圖片仍在 R2，但引用它的貼文消失了，就沒人看得到；之後若要清理再另外處理。預演的回應多了 `tables` 與 `rows`。`book:ticket:`（匯入用的一次性憑證）不還原。`book:version` 會設成比現在和備份都大的數字，讓所有瀏覽器重新下載內容。

還原 `version: 2` 的備份時，帳號也回到那一天：

- 備份之後註冊的帳號、送出的申請、上傳的頭像都會被刪掉；被刪掉的帳號照刪除帳號的方式處理（離開牌桌、從挑戰與邀請裡移除、好友與通知清掉）。備份之後才刪掉的帳號會回來；改過的密碼、權限、頭像回到備份那天。
- **好友與封鎖**也回到備份那天（備份之後加的好友、封鎖或解除封鎖都還原）；名單裡只留備份裡有的帳號之間的關係，不會為不在備份裡的帳號帶回好友或封鎖（`planRestore` 略過，`reloadAccounts` 重讀名單時也清掉）。2026-11-04 以前的備份沒有好友與封鎖：還原時名單不動，只清掉被刪掉的帳號。
- **所有人都要重新登入**：登入狀態不在備份裡，還原後全部登入失效、所有連線斷開（包括執行還原的管理員自己）。社團的物件會重新讀取帳號，大廳不會顯示舊的社員。邊緣通行證（§4.5）同時列進撤銷清單，Worker 立刻不認。
- 還原前先在社團公告，避免有人在牌桌中途被登出。

1. 決定要還原到哪一天：`GET /backups`。
2. **先備份現況**：`POST /backups`（還原錯了還能回來；注意同一天會覆蓋當天的檔，要保留今天稍早的版本就先下載：`npx wrangler r2 object get tku-bridge-backups/daily/<日期>.jsonl --remote --file before-restore.jsonl`）。
3. 預演：`POST /backups/restore { name }`，看 `puts`、`deletes` 合不合理；`steps` 是之後會讀的：`activityParts`、`activityComplete`（`false` 表示那天的活動沒寫完，寫到的還是會補）、`gameObjects`、`boardsNow`（現在有幾副，和那份標頭的 `boards` 比）。
4. 還原：`POST /backups/restore { name, dryRun: false, confirm: name }`。回來只表示核心好了。
5. `GET /backups` 看 `steps.restoring`（`stage`：`activity`→`games`→`replica`、`left`、`boards`）直到變 `null`；結果在 `steps.lastRestore`（`merged`、`boards`、`gone`，`badParts`、`badLines` 應該都是 0）。
6. 到淡江橋譜重新整理，確認特約內容與分類是備份那天的樣子；重新登入淡江牌桌，確認社員名單與頭像是備份那天的樣子；打開淡江橋館的討論區，確認最新的貼文是備份那天的。

**整個物件遺失**（資料全沒了，R2 還在）：

1. 公告維護，不要讓社員先打牌或發私訊：新的私訊、留言編號從 1 開始，和備份裡相同編號的列會擋掉備份裡那一列。
2. 淡江：重新部署後註冊一個新帳號（第一個帳號是管理員，還原時會被刪掉）。其他社團：社團物件沒有 `meta:club` 什麼都不回答，要平台先重新核准（§4.20，`provisionFounder`）。
3. 照上面 3～6 還原**最新一天**。`meta:settings`、推播、通知不會回來；邀請碼與人數上限回到 `wrangler.jsonc` 的值，在管理頁重設。還原前開著的牌桌在大廳看不到了（目錄 `tabledir:` 不在備份裡），社員重開一桌就好。
4. 牌局一天回來約 3,000 副（上面的「寫入額度」），最近的先回來。

兩次備份之間打的牌：下一次備份前只在社團裡，物件遺失就沒了（同其他資料）；D1 副本還有那些牌的摘要，但沒有叫牌與打牌，`replica` 階段會拿掉。

要看備份內容：`npx wrangler r2 object get tku-bridge-backups/daily/<日期>.jsonl --remote --file backup.jsonl`，用文字編輯器打開（每行一個 key）；`games/00000001.jsonl`、`activity/<日期>/0001.jsonl` 同樣。

### 還原演練（上線後做一次，AC-10.5）

演練要真實環境，部署後由人執行一次，結果記在這裡：

1. [x] 啟用後隔天確認 R2 有自動產生的 `daily/<日期>.jsonl`，日誌有 `event = backup`、`ok = true`。（2026-10-26～10-30 每天都有，約 23–25 KB）
2. [x] 用編輯帳號在橋譜改一個特約的摘要（例如加上「演練」兩字）並儲存，記下 `GET /api/book/manifest` 的版本號。（`good-bad-2nt`，改完版本號 3）
3. [x] 預演還原前一天的備份：`puts`、`deletes` 數量合理（`deletes` 應該包含剛剛那筆版本紀錄）。（2026-10-30 演練時改成先 `POST /backups` 備份現況、改摘要、再還原這一份當天的備份，避免還原掉 10-29 之後 seed 的內建特約：`puts` 59（60 個 key 少了不還原的 `book:ticket:`）、`deletes` 3、討論區 4 列）
4. [x] 真的還原；`GET /api/book/manifest` 的版本號變大，橋譜重新整理後那個特約的摘要回到改之前，版本紀錄裡沒有剛剛那一筆。（還原 466 ms；之後 `seed-builtin --verify` 確認 22 個內建特約與搜尋索引逐字一致；摘要與版本號由重新登入後目視確認）
5. [ ] 牌局紀錄不受影響；所有人被登出，重新登入後帳號與頭像是備份那天的樣子（演練前一天之後換的頭像會換回去）。（還原回 200、所有連線斷開；重新登入後的目視確認待補）
6. [x] 記錄日期、執行人、備份大小與花的時間：

| 日期 | 執行人 | 備份檔 | keys／大小 | 結果 |
| --- | --- | --- | --- | --- |
| 2026-10-30 | 管理員 IceBanana（Console 執行腳本） | `daily/2026-10-30.jsonl`（11:05Z 手動備份，格式第 3 版） | 60 keys＋討論區 4 列／約 600 KB；備份 0.9 秒 | 預演與還原都 200：puts 59、deletes 3、rows 4，還原 466 ms；內建特約逐字一致 |

### 牌局的還原演練（`e11-t12` 要做完才能勾；第 4 版部署後由人執行）

程式與測試都在記憶體裡的 R2 與 SQLite 上跑過，**還沒有在真的 R2、真的 Durable Object 上跑過**。`ctx.abort`、每一步的 CPU 與 alarm 的節奏都要在這裡確認。

**在 staging 做**（staging 預設沒有 `BACKUPS` binding、cron 也關著，§2.1；要先開一個測試用 bucket，綁在 staging 上，演練完拿掉，不要用正式站的 bucket）：

1. [ ] 打幾副牌（或放三個機器人打），`POST /backups`，看 R2 出現 `daily/`、`activity/<日期>/`、`games/`，日誌有 `step: activity`、`step: sweep`，都是 `ok: true`；Workers Logs 看這些 alarm 有沒有 `exceededCpu`。
2. [ ] 健康還原：預演、還原，`steps.lastRestore` 的 `merged`、`boards` 是 0，物件沒有重啟（開著的牌桌沒斷），打到一半的牌能打完。
3. [ ] 刪掉幾副（`wrangler` 或測試用的腳本）再還原：`boards` 等於刪掉的數量，紀錄列表與搜尋回來，日誌沒有 `badLines`。
4. [ ] 全失：刪掉 staging 的社團物件（或換一個社團 id 走 `CLUBS`），新物件還原：社員、紀錄列表、搜尋、單副紀錄、私訊、收藏、挑戰結果、積分都回來；確認 `ctx.abort` 之後工作自己接著做完；`index_meta` 的 `ready` 是 1。
5. [ ] 帶著一場開著的挑戰與一桌打到一半的牌做第 2 步，確認都沒壞。

**正式站**：

6. [ ] 部署後隔天看 R2 有 `games/`，第一輪掃完（`step: sweep`），`boards` 等於 `daily` 標頭的 `boards`。
7. [ ] `GET /backups` 的 `usage.bytes` 與估算差不多；連續 14 天後看第二輪掃完，第三輪之後舊物件有被刪掉。
8. [ ] 預演一次（`dryRun`，不真的還原），`gameObjects`、`activityComplete` 合理。不用在正式站做全失演練。
9. [ ] 記錄日期、執行人、物件數與大小、花的時間，加到上面的表，然後才勾 `e11-t12`。

## 4.5 紀錄頁由 Worker 從 D1 回答、邊緣通行證（H2a，`e11-t19`、`e11-t20`）

從這一版起，紀錄列表與搜尋由 Worker 直接從 **D1 的副本**回答，牌桌的連線用**簽章的通行證**確認是誰，兩者都不必叫醒社團的物件（`ARCHITECTURE.md` §5.12）。正本仍在社團的物件裡，副本或通行證不能用時一律照舊交給社團。

### 合併**之前**要做的（只做一次）

`wrangler.jsonc` 裡已經填好 2026-10-26 建立的兩個 D1：正式站 `tku-bridge-history`（`0ffccba3-…`）與 staging `tku-bridge-history-staging`（`0f2e0cc8-…`）。之後要重建時（id 換了就要更新 `wrangler.jsonc`，否則部署會失敗）：

1. 在專案資料夾建兩個資料庫（免費方案最多 10 個）：

   ```bash
   npx wrangler d1 create tku-bridge-history
   npx wrangler d1 create tku-bridge-history-staging
   ```

   每個指令會印出 `database_id`（一串 UUID）。**兩個 id 不要搞混**：正式站的貼到 `wrangler.jsonc` 最上層 `d1_databases` 的 `database_id`，staging 的貼到 `env.staging.d1_databases`。PR 預覽沒有 D1，不用建。貼好 commit 到這個 PR 的分支（或把兩個 id 貼在 PR 留言，由 AI 協作者幫你改）。

   表不用自己建：社團的物件第一次載入時會建（`CREATE TABLE IF NOT EXISTS`），也不需要 `wrangler d1 migrations`。

2. 設定通行證的 secret（正式站與 staging 各一個、**不要相同**；值是一串隨機字，不必記住，換掉只是讓所有通行證失效、自動改問社團）：

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # 產生一串，複製
   npx wrangler secret put EDGE_AUTH_SECRET                                      # 貼上（正式站）
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # 再產生一串
   npx wrangler secret put EDGE_AUTH_SECRET --name tku-bridge-table-staging      # 貼上（staging）
   ```

   `secret put` 會立刻讓目前的版本拿到這個值；舊程式不認得它，沒有影響。沒設也可以合併：只是不發通行證，Worker 什麼都問社團（跟 H1 一樣）。PR 預覽每次部署自動產生一個（`.github/workflows/preview.yml`），但預覽沒有 D1、查不了撤銷清單，所以 Worker 不認通行證、一律問社團（`e11-t28`）。

   **撤銷清單**（`e11-t28`）：登出、登出其他裝置、改密碼、刪帳號時，社團把結束的 session 寫進同一個 D1 的 `pass_revocations` 表，Worker 每次靠通行證回答前先查，所以登出後通行證立刻失效。表由第一次撤銷自動建立。查看：`npx wrangler d1 execute tku-bridge-history --remote --command "SELECT COUNT(*) FROM pass_revocations"`（只留最近 12 分鐘的）。

### 部署與檢查

1. 合併後 CI 綠了自動部署。不用挑時間：沒有新的 Durable Object migration，部署本身跟平常一樣只會讓連線斷一下再自動接回。
2. 社團的物件載入後開始填副本：每秒 20 副，一萬副約 8–10 分鐘。填完之前紀錄頁照舊由社團回答。
3. 檢查：
   - Logs 搜尋 `event = replica`：應該看到 `{"event":"replica","step":"fill","ok":true}`；`ok: false` 的話看 `error`（常見：id 貼錯）。
   - 副本完整、筆數對：

     ```bash
     npx wrangler d1 execute tku-bridge-history --remote --command "SELECT club_id, value FROM index_meta WHERE key = 'ready'"
     npx wrangler d1 execute tku-bridge-history --remote --command "SELECT club_id, COUNT(*) FROM boards_index GROUP BY club_id"
     ```

     淡江（`tku`）的 `ready` 是 `1`；筆數等於社團的紀錄數（管理頁、或任一社員紀錄頁「全部」的總數，加上沒公開的挑戰／隊制賽牌局）。
   - 登入後打開紀錄頁，Logs 搜尋 `event = edge`：有 `status: 200` 就是 Worker 從 D1 回答的；`fallback: notReady` 表示還在填，`fallback: error` 表示 D1 出錯（交給社團了，使用者看不出來）。
   - 瀏覽器開發者工具 → Application → Cookies 有 `tbt_pass`（設了 secret 才會有）。開一桌，Logs 裡不應該每次連上桌都出現社團的 `http` 紀錄。
4. 打一副，十秒內出現在紀錄頁（副本約晚 1–2 秒）。

### 出問題時（切回去）

```bash
npx wrangler deploy --var HISTORY_D1:off   # 紀錄頁改回社團回答，社團停止寫 D1，並告訴 D1「副本不完整」
npx wrangler deploy --var EDGE_AUTH:off    # 不發也不認通行證，Worker 什麼都問社團
```

兩個互不影響，資料都不會掉（正本在社團）。要一直維持關閉，就把 `"HISTORY_D1": "off"` 或 `"EDGE_AUTH": "off"` 加進 `wrangler.jsonc` 的 `vars` 開 PR（否則下一次 CI 部署會再打開）。拿掉再部署：副本從頭重填，填完才讓 Worker 讀。

要整個拿掉 D1：先照上面關掉、部署，再從 `wrangler.jsonc` 刪掉 `d1_databases`、部署，最後 `npx wrangler d1 delete tku-bridge-history`。**不要直接刪資料庫而不先關掉**：Worker 會一直讀不到而改問社團（不會壞，但日誌會一直有 `fallback: error`）。

### 額度

D1 免費額度（每天讀 500 萬列、寫 10 萬列、5 GB）的估算在 `ARCHITECTURE.md` §5.12「免費方案」：社團現在的量遠低於上限。Dashboard → Storage & Databases → D1 → `tku-bridge-history` → Metrics 可以看每天讀寫的列數。超過時紀錄頁自動改由社團回答，寫入隔天補上。

## 4.6 每場挑戰與隊制賽一個 Durable Object（H2b、H2c，`e11-t18`）

從這一版起，每場挑戰**可以**在自己的 Durable Object（`EventObject`）裡跑：狀態、12 小時前的提醒、截止結算都在那一場的物件，社團的物件（`Club`）留一份副本給所有頁面讀，並負責通知、收桌與公開牌（`ARCHITECTURE.md` §5.12「H2b」）。`wrangler.jsonc` 多了 `EVENT` binding（三個環境各一份）與 migration `v3`（`new_sqlite_classes: ["EventObject"]`，只新增類別，部署時自動套用）。**H2c 起隊制賽也一樣**：每場開著的隊制賽在自己的 `EventObject`（`match:<id>`），同一個類別、同一個開關，不用新的 binding 或 migration（`ARCHITECTURE.md` §5.12「H2c」）。

**開關 `EVENT_OBJECTS`，預設關**：只有值是 `on` 才用 `EventObject`。正式站的 `vars` 沒有它，所以**合併、部署這一版之後正式站的行為不變**：挑戰照舊在社團的物件裡，社團第一次載入時只多建幾個表（`event_homes`、`match_homes` 空的；`challenge_settled` 把已經結束或已經提醒的舊挑戰、`match_settled` 把已經結束的舊隊制賽標成做過，不會重發通知）。staging 與 PR 預覽在 `wrangler.jsonc` 已經設成 `on`，可以先在那裡試。**正式站什麼時候打開由社長決定。**

### 先在 staging 試（已預設開）

1. `https://<staging 網域>/api/health` 的 `events` 是 `{"objects":N,"unconfirmed":0}`：N 是住在物件裡的挑戰數，`unconfirmed` 不是 0 表示有物件還沒收下（60 秒後重試，看 Logs 的 `crash`，`where` 是 `moveEventsOut` 或 `adoptChallenge`）。
2. 建一場挑戰、對方接受、各打一副：挑戰頁的進度與名次正確；Dashboard → Durable Objects 出現 `EventObject`。
3. 取消一場、或等一場到期（可以建 1 天的）：大家收到該收的通知、只收一次；挑戰的牌之後在紀錄頁對所有人公開。
4. 隊制賽：`/api/health` 的 `matchEvents` 同上（`where` 是 `moveMatchesOut` 或 `adoptMatch`）。開一場 4 副的隊制賽（其他座位放機器人）、開始、打完：比分正確、兩室都打完的副公開、完賽通知只來一次；中途暫停、裁定、替補也試一次。

### 正式站打開（社長決定之後）

1. 挑沒有挑戰快要截止的時候。開一個 PR，把 `"EVENT_OBJECTS": "on"` 加進 `wrangler.jsonc` 最上層的 `vars`，CI 綠了合併自動部署（只用 `npx wrangler deploy --var EVENT_OBJECTS:on` 也可以，但下一次 CI 部署會把它關回去）。
2. 社團的物件重新載入時，把每場**還開著**的挑戰與隊制賽一場一場搬進各自的物件（`meta:events`、`meta:matches` 1 → 2），已經結束的留在社團。進行中的隊制賽也可以搬：兩室的牌桌不動，下一副的結果直接送到比賽的物件。中途被回收或某一場失敗都沒關係：失敗的 60 秒後再搬，重做不會重複；搬到一半時那一場照樣能用（物件第一次被呼叫時會拿社團的副本）。
3. 檢查：
   - `/api/health` 的 `events.objects` 等於開著的挑戰數、`unconfirmed` 是 0。
   - Logs 搜尋 `eventsMoved`：`{"event":"eventsMoved","to":"objects","moved":N,"failed":0}`（沒有開著的挑戰就沒有這一行）；`failed` 不是 0 時看同一時間的 `crash`（`where: "moveEventsOut"`）。
   - 打開一場進行中的挑戰：進度、名次跟搬之前一樣；再打一副，結果有算進去。
   - 隊制賽：`matchEvents.objects` 等於開著的隊制賽數；Logs 的 `eventsMoved` 多一行 `"kind":"matches"`；進行中的那場比分跟搬之前一樣，再打一副有算進去。
   - 等下一次提醒或截止（或在 staging 先試過）：通知只來一次。

### 出問題時（切回去）

把 `vars` 裡的 `EVENT_OBJECTS` 拿掉（或改成 `off`）再部署；急的話先 `npx wrangler deploy --var EVENT_OBJECTS:off`。社團的物件重新載入時把每場挑戰與隊制賽從它的物件拿回來（那一場先停住，不再改、不跑工作、不回報），寫回社團的表、刪掉 `event_homes` 那一列、在社團排好提醒與截止，再清掉那個物件；全部搬完 `meta:events`（隊制賽是 `meta:matches`、`match_homes`）回到 1，Logs 有 `{"event":"eventsMoved","to":"club",...}`（隊制賽多 `"kind":"matches"`）。拿不回來的那一場繼續在物件裡照常運作，稍後再試。正本只會在一個地方（社團或那一場的物件），所以怎麼切都不會掉挑戰、隊制賽或結果。雙人賽（ARCHITECTURE.md §5.22）不搬回來：已經在物件裡的那幾場繼續從物件存取，關掉之後新建的才在社團。**不要**刪掉 `EventObject` 類別或 migration `v3`：Cloudflare 會拒絕部署，要刪得另外加一個 `deleted_classes` 的 migration（會連資料一起刪）。

## 4.7 系統狀態、指標與負載測試（H3，`e11-t21`、`e11-t22`）

- **系統狀態**：管理頁最後一個區塊「系統狀態」：在線人數、桌數、正在打牌的人、機器人座位、最近一小時的動作數與 p95 耗時、錯誤率、重連率、機器人延遲（每一步比該出的時間晚多久，平均／最長）、打完的牌、挑戰物件數。資料是 `/api/health`（不需登入、只有數量），開著時每 30 秒更新。社團的物件重新部署後從上一次寫回的數字接著算（最多差一分鐘）。
- **告警**：亮起時社團的管理員會收到通知（鈴鐺；在「我的帳號」開了推播的「管理」那一組也會收到推播），同一種持續時只通知一次，全部恢復時再通知一次；有活動或告警亮著時每 5 分鐘檢查一次（ARCHITECTURE.md §5.13）。有紅色的提示時：
  - 「伺服器錯誤偏多」：Logs 用 `level = error` 或 `event = crash` 篩選，看 `where`。
  - 「重連偏多」：剛部署過（每次部署所有人都會重連一次）就不用管；不然看 Logs 有沒有 `crash`，或 Dashboard 的 Durable Objects 有沒有錯誤。
  - 「動作變慢」：多半是社團的物件太忙（大廳人很多，`docs/LOAD.md` §5）。
  - 「機器人出牌變慢」：機器人平均比該出的時間晚超過 1 秒。看 Logs 有沒有 `robot brain` 的警告（遠端大腦逾時）、`crash`，或 Dashboard 的 Durable Objects 有沒有錯誤（alarm 晚到、儲存慢）。規則機器人自己想的時間在 Workers 裡量不到（時鐘只在 I/O 後前進），要看 `$workers.cpuTimeMs`。
- **CPU**：Dashboard → Workers & Pages → `tku-bridge-table` → Observability（Logs）→ 查詢 `$workers.cpuTimeMs`（每次呼叫的 CPU，含 Durable Object）；也可以按 `$workers.scriptName`、`$workers.entrypoint` 分組看 p99。
- **外部監控**（沒有設定，要不要由社長決定）：UptimeRobot 之類的免費服務每 5 分鐘讀一次 `/api/health`、檢查內容有 `"alerts":[]`，一天約 288 個 Worker 請求＋288 個 Durable Object 請求（不到每日額度的 0.3%）。
- **負載測試**：只對本機、staging 或 PR 預覽（指令會拒絕正式站），遠端一次不超過每日額度的 15%（指令會先估算，超過就拒絕）。做法與結果在 `docs/LOAD.md`：

```bash
LOAD_PASSWORD=... LOAD_INVITE_CODE=... npm run load -- --url https://tku-bridge-table-pr-<號>.<子網域>.workers.dev   --users 30 --tables 5 --robot-tables 2 --watchers 6 --minutes 5 --challenge 3 --dry-run   # 先看估算
```

## 4.8 圖片檔案（淡江橋譜 e11-t02，R2 bucket `bridgebook-files`）

討論區貼文與文章的圖片存在 R2 bucket `bridgebook-files`（binding `FILES`，程式在 `worker/files.ts`，規格在 `shared/files.ts`、ARCHITECTURE.md §5.14）。頭像**不在這裡**（仍在 `avatar:`，§4.4）。

**現在的狀態**：2026-10-29 已建 bucket 並打開 `FILES` binding。（binding 指向不存在的 bucket 時 `wrangler deploy` 會失敗；沒有 binding 時圖片 API 一律回 503（`filesOff`），其他功能照常。）

### 啟用（只做一次）

1. 建 bucket：

   ```bash
   npx wrangler r2 bucket create bridgebook-files
   npx wrangler r2 bucket list         # 確認有 bridgebook-files
   ```

2. 開一個 PR，把 `wrangler.jsonc` 裡 `r2_buckets` 的 `FILES` 那一行取消註解（保留前面的逗號），CI 綠了合併；合併即部署。
3. 檢查：登入後 `POST /api/files/ticket` 不再回 503。

- **只有正式站**：staging 與 PR 預覽沒有 `FILES`（`r2_buckets` 不繼承），在那裡上傳圖片回 503。
- **額度**：R2 免費 10 GB；每人每天最多 30 張、每張 ≤ 2 MB、縮圖 ≤ 256 KB；電子書 PDF 每本 ≤ 50 MB（橋館 e5-t09）。超過 8 GB 時管理員會收到通知（`e5-t15`），會超過 10 GB 的上傳一律拒絕。
- **電子書**（橋館 e5-t09，2026-10-29）：沿用同一個 bucket，不用另建；bucket 啟用後橋館的電子書頁才能上傳與閱讀。
- **備份**：每日備份含 `file:meta:`（誰上傳、型別、大小）、`file:secret`（簽網址的金鑰）與 `ebook:`（電子書的資料）；圖片與 PDF 本身只在 R2，不另外備份。

## 4.9 橋館的內建特約（L0，2026-10-29）

橋館的 22 個內建特約原本打包在橋館的靜態網站裡（知道網址就抓得到）；2026-10-29 起存在這個 Worker（`book:builtin:*`，ARCHITECTURE.md §5），只有登入的社員讀得到。**這個 repo 是公開的，內容不放這裡**：特約的原始檔在橋館的 private repo，由它的 `scripts/seed-builtin.ts` 寫入（橋館 `CONTENT_GUIDE.md`）。

- 權杖：`BOOK_SEED_TOKEN`（隨機 32 字以上）。設定：`npx wrangler secret put BOOK_SEED_TOKEN`；同一個值放在橋館本機的 `.env.seed`（不 commit）。沒有權杖時，管理員登入後在瀏覽器 Console 呼叫 `PUT /api/book/builtin` 也可以。
- 寫入一律先預演（橋館 `npm run seed-builtin` 預設就是預演），看報告再 `-- --apply`，最後 `-- --verify` 逐字比對。
- **還原備份之後**：備份範圍含 `book`，所以還原到寫入內建特約之前（2026-10-29 前）的備份會把內建特約一起刪掉，橋館會變成空的。還原後在橋館重跑一次 `npm run seed-builtin -- --apply`。
- PR 預覽與 staging 各有自己的儲存，要看內容就對它們的網址各寫入一次（`--base <網址>`，權杖用那個環境的 secret）。

## 4.10 橋館特約的匯出備份（L1，`e8-t12`）

`GET /api/book/export` 回社員讀到的全部特約（內建層＋線上版本蓋上去，`BookExport`，ARCHITECTURE.md API 表）。橋館的 GitHub Action（`.github/workflows/content-backup.yml`）每天用它把特約備份到一個 **private** repo 的 `content-backup` 分支（橋館 `CONTENT_GUIDE.md` §5）。

- 權杖：`BOOK_EXPORT_TOKEN`（隨機 32 字以上，**和 `BOOK_SEED_TOKEN` 不同值**：它只能讀匯出，不能寫）。設定：`npx wrangler secret put BOOK_EXPORT_TOKEN`；同一個值放在橋館 repo 的 Actions secret `BOOK_EXPORT_TOKEN`。
- 沒有權杖時只有管理員登入後能匯出（瀏覽器 Console `fetch('/api/book/export')`）。
- 這份是 Git 上的文字備份與變更紀錄，不取代 §4.4 的每日備份（那份含帳號、紀錄與所有版本）。

## 4.11 橋館制度卡 PDF（Browser Run，橋館 e3-t13）

橋館制度卡頁的「下載 PDF」把卡頁的列印版面（樣式內嵌、不含程式）送到 `POST /api/book/card-pdf`，Worker 用 Cloudflare **Browser Run**（原名 Browser Rendering）的 `quickAction('pdf')` 印成 A4 PDF 回傳（`worker/card-pdf.ts`）。只給登入的社員。

- **綁定**：`wrangler.jsonc` 的 `"browser": { "binding": "BROWSER" }`，正式站、staging、PR 預覽各一份。Workers 免費方案就有，不用到 Dashboard 開通、不用付款方式。
- **額度**（免費方案，2026-10 Cloudflare 文件）：每天 10 分鐘瀏覽器時間、同時 3 個瀏覽器、每 20 秒開 1 個新的。一張卡約 1–5 秒，一天約一兩百份。Worker 自己再限制：每人一次最多 5 份、之後每 2 分鐘 1 份；全社每天用到 8 分鐘就停（留 2 分鐘給 Dashboard 試用）；同一份內容一小時內直接回記憶體裡的結果。計數都在記憶體，Durable Object 被回收就重算。
- **失敗時**：沒有綁定、Browser Run 失敗回 503 `cardPdfOff`，額度用完回 429 `cardPdfBusy`；橋館都改開瀏覽器的列印視窗（和 L4 之前一樣）。
- **安全**：頁面在 Browser Run 裡不跑 JavaScript、擋掉所有 http(s) 請求，字型用 Browser Run 內建的（Arial、Noto CJK），所以不會去抓任何網址。
- **用量**：Cloudflare Dashboard 的 Browser Run 頁面看每天用掉的時間。
- **關掉**：拿掉 `wrangler.jsonc` 的三個 `browser` 綁定再部署，橋館自動退回瀏覽器列印。

## 4.12 防作弊報表的鹽（H6b，`e11-t25`）

管理頁的「防作弊報表」（ARCHITECTURE.md §5.17）把登入時的 IP 加鹽做雜湊，用來比對「同一個小網路」。鹽是 Worker secret `SEEN_SALT`，**不存在社團的儲存裡**：拿到儲存或備份的人沒有鹽，就無法窮舉 IPv4 還原位址（社長 2026-11-02 決定）。

### 部署這個版本**之前**（只做一次）

正式站與 staging 各一個、**不要相同**；值是一串隨機字，不必記住：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # 產生一串，複製
npx wrangler secret put SEEN_SALT                                             # 貼上（正式站）
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # 再產生一串
npx wrangler secret put SEEN_SALT --name tku-bridge-table-staging             # 貼上（staging）
```

- 沒設（或少於 16 字）也能部署：報表**只比對同一個瀏覽器**，不記網路、沒有「共用網路」；報表上方會寫「還沒有設定網路雜湊的鹽」，日誌有 `seenSaltMissing`。設好之後從下一次登入或連線開始記網路。
- PR 預覽不設（每次部署產生新的鹽，雜湊會對不起來），所以預覽站只比對瀏覽器。
- **不要隨便換**：換了之後新舊雜湊對不起來，舊的網路紀錄不會再配對，90 天內自然清掉；外洩時才換。
- 合併前的 PR 版本曾把鹽存在社團儲存的 `meta:seenSalt`，那個版本沒有上過正式站；程式不再讀它，用它算的雜湊作廢，不用處理。

## 4.13 申請加入的防濫用（H5b，`e1-t33`）

申請加入有兩道（ARCHITECTURE.md §5.2）：

- **同一個網路一小時最多 10 次**（送出的申請與錯的邀請碼都算），一直都開，不用設定。位址只存加鹽的雜湊；鹽是 §4.12 的 `SEEN_SALT`，沒設時次數只在記憶體、物件被回收就重算（照樣有效，只是比較鬆）。社團的招生活動如果大家都連校園 Wi-Fi（同一個對外 IP），一小時超過 10 人申請會被擋：請部分新生改用手機網路，或由管理員在管理頁直接新增帳號（不算次數）。
- **Cloudflare Turnstile**（人機驗證），預設關。

### 打開 Turnstile

1. **先確認淡江橋館也送 `turnstileToken`**：橋館的申請也走 `/api/register`，這邊打開之後，還沒改的橋館送申請會被擋（`captchaFailed`）。橋館要做的：申請表單呼叫 `GET /api/register/options`，有 `turnstileSiteKey` 就畫 Turnstile、送出時帶 `turnstileToken`，並在它的 CSP 放行 `https://challenges.cloudflare.com`（script 與 frame）。
2. Cloudflare 控制台 → Turnstile → Add widget：網域加上正式站與橋館的網域（staging 用另一個 widget，網域是 staging 與 `localhost` 以外的預覽網域）；模式選 **Managed**。
3. 設定（正式站；staging 加 `--name tku-bridge-table-staging`，用 staging 的那組）：

```bash
npx wrangler secret put TURNSTILE_SECRET_KEY        # 貼上 widget 的 Secret Key
```

   site key 是公開的，放 `wrangler.jsonc` 的 `vars`（`"TURNSTILE_SITE_KEY": "0x4AAAA…"`）後部署；或部署時 `--var TURNSTILE_SITE_KEY:0x4AAAA…`。
4. 檢查：開申請加入，表單上出現 Turnstile；`curl -s https://<網站>/api/register/options` 回 site key；不帶 token 直接 `POST /api/register` 回 403 `captchaFailed`。開發者工具的 Console 不應有 CSP 錯誤（`_headers` 已放行 `challenges.cloudflare.com`，docs/SECURITY.md §2）。

- **關掉**：`wrangler secret delete TURNSTILE_SECRET_KEY`（或拿掉 site key）再部署，表單就不顯示、伺服器不驗證。
- 本機開發、測試、PR 預覽都不設，不受影響。想在本機試，`.dev.vars` 可以放 Cloudflare 的測試金鑰（site key `1x00000000000000000000AA`、secret `1x0000000000000000000000000000000AA`，永遠通過）。
- 連不到 Cloudflare 的驗證時一律不放行（申請者看到「人機驗證沒有通過」，再試一次）；日誌有 `turnstileFailed`。

## 4.14 Email 綁定與 Email 重設密碼（H5a，`e1-t29`、`e1-t30`）

寄信用 Resend（ARCHITECTURE.md §5.20 有選型）。**沒設定也能部署**：Email 功能自動關閉（「我的帳號」沒有 Email、登入頁的忘記密碼只有管理員核准），其他功能不受影響。

### 啟用（只做一次）

1. 到 <https://resend.com> 註冊（免費方案：每月 3,000 封、每天 100 封），**Domains → Add Domain** 加社團的網域，照畫面把 SPF、DKIM 的 DNS 紀錄加到網域的 DNS，等狀態變成 Verified。沒有自己的網域就不能寄給社員（`onboarding@resend.dev` 只能寄給 Resend 帳號自己的信箱，只適合試用）。
2. **API Keys → Create API Key**，權限選 **Sending access**、網域選上面那個。
3. 設定 Worker（正式站與 staging 可以用同一個金鑰，寄件人可以不同）：

   ```bash
   npx wrangler secret put RESEND_API_KEY                                   # 貼上 re_ 開頭的金鑰（正式站）
   npx wrangler secret put RESEND_API_KEY --name tku-bridge-table-staging   # staging
   ```

   寄件人 `MAIL_FROM` 加到 `wrangler.jsonc` 的 `vars`（或用 secret，一樣有效），要是驗證過的網域上的地址，例如 `"MAIL_FROM": "TKU BridgeTable <no-reply@example.org>"`。
4. 部署後到「我的帳號」綁定自己的 Email，確認收得到驗證信；登出後在登入頁按「忘記密碼？」，應該先看到「用 Email 重設密碼」。

- 兩個都設才會打開；只設一個等於沒設。
- 寄不出去時（金鑰錯、網域沒驗證、超過額度），綁定會顯示「信寄不出去」，重設申請照樣回「已寄出」（不能洩漏帳號有沒有 Email），日誌有 `mailFailed`（`kind: verify` 或 `reset`）。
- 關掉：`npx wrangler secret delete RESEND_API_KEY`。已綁定的 Email 留在帳號裡，重新打開後照樣能用。
- PR 預覽不設，所以預覽站沒有 Email。

## 4.15 管理員的兩步驟登入（`e11-t31`）

不用設定任何 secret，部署後就有。**管理員一定要開**（社長 2026-11-02）：沒開的管理員照樣能登入、打牌，但管理頁只顯示「請先開啟兩步驟登入」的橫幅，所有要管理員或權限的功能（核准申請、社員、設定、橋館的編輯與審核、論壇管理等）都會被伺服器擋下，訊息是「管理員要先開啟兩步驟登入才能使用管理功能」。一般社員不受影響。

**部署這個版本後，社長（唯一的管理員）要立刻開啟**，否則管理功能都不能用：

1. 手機裝一個驗證 App（Google Authenticator、Microsoft Authenticator、1Password、Bitwarden 等都可以）。
2. 「我的帳號」→「兩步驟登入」→ 輸入密碼 →「開始設定」。用驗證 App **掃描畫面上的 QR code**；在手機上也可以直接點「用驗證 App 開啟」，或在 App 裡手動輸入畫面上的金鑰。
3. 輸入 App 顯示的 6 位數驗證碼 →「開啟兩步驟登入」。畫面會顯示 **10 組備用碼，只顯示這一次**，抄下來或存在密碼管理器（和手機分開放）。這個分頁保持登入，其他裝置會被登出。
4. 之後登入：帳號密碼對了以後，登入頁會多一格「驗證碼」，輸入 App 上的 6 位數；手機不見時輸入一組備用碼（每組只能用一次）。淡江橋館的登入頁也一樣（橋館加上驗證碼欄位的版本部署之後）。

- 新設的管理員也一樣：被設成管理員後，要自己到「我的帳號」開啟才能用管理功能。關掉兩步驟登入的管理員也會立刻回到「要先開啟」。
- staging 與 PR 預覽的種子帳號 `admin` 也一樣，腳本怎麼過這一關見 §2.1：沒有例外，也沒有繞過的旗標。
- 驗證碼連續錯 5 次，那個帳號 15 分鐘內不能登入（不論從哪裡）；有驗證過的 Email 會收到通知，表示有人知道密碼，要立刻改密碼。用了備用碼、或兩步驟登入被關掉時，也會寄通知信（Email 功能要打開，§4.14）。
- 備用碼快用完時，在「我的帳號」→「產生新的備用碼」（要密碼和驗證碼），舊的全部失效。
- 改密碼、Email 重設密碼都**不會**關掉兩步驟登入：拿到信箱的人也還要驗證碼。
- 手機與備用碼都不見、而**有另一位管理員**：請他在社員列表「⋯」→「關閉兩步驟登入」（先確認是本人），再用密碼登入、重新開啟。

### 最後手段：只有一位管理員又遺失手機與備用碼

社長是唯一的管理員，也是 Cloudflare 帳號的擁有者，所以救援放在 **Cloudflare 帳號這一層**：用一個臨時的 Worker secret `TWO_FACTOR_RESET_TOKEN` 打開一條只能清掉兩步驟登入的路由，用完就刪。**平常這個 secret 不存在**，那條路由回 404，跟不存在一樣；沒有 Cloudflare 帳號的人（包括知道密碼的人）設不了它，所以不是網頁上的後門。（wrangler 沒有指令能直接改 Durable Object 裡的帳號資料，從備份還原又會把其他人的新資料一起倒回去，所以不用那兩種方法。）

在專案資料夾（已經 `npx wrangler login` 登入 Cloudflare 帳號）：

1. 產生一個隨機權杖（64 個十六進位字），先記在這個終端機裡：

   ```bash
   TOKEN=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
   echo "$TOKEN"
   ```

2. 設成 secret（貼上剛剛的權杖；設 secret 會讓 Worker 重新部署，約幾秒鐘）：

   ```bash
   echo "$TOKEN" | npx wrangler secret put TWO_FACTOR_RESET_TOKEN
   ```

3. 清掉那個帳號的兩步驟登入（`username` 換成管理員的帳號名稱）：

   ```bash
   curl -sS -X POST https://tku-bridge-table.genelee-pro.workers.dev/api/ops/two-factor-reset      -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json"      -d '{"username":"管理員帳號"}'
   ```

   成功會回 `{"username":"…","cleared":true}`。回 404（`noSuchApi`）表示 secret 還沒生效或權杖不對，等幾秒再試；`userGone` 是帳號名稱打錯；`twoFactorOff` 是那個帳號本來就沒開。

4. **立刻刪掉 secret**（這一步不能省）：

   ```bash
   npx wrangler secret delete TWO_FACTOR_RESET_TOKEN
   ```

   刪掉後再呼叫一次第 3 步，應該回 404。

5. 用密碼登入，照上面的步驟重新開啟兩步驟登入（舊的備用碼已經失效）。

- 清掉時那個帳號的所有裝置都會被登出，有驗證過的 Email 會收到「兩步驟登入被關掉」的通知；Workers Logs 會有一筆 `twoFactorOwnerReset`（不記是誰）。收到通知卻不是自己做的，表示有人拿到了 Cloudflare 帳號：先改 Cloudflare 帳號的密碼並開它的兩步驟驗證。
- Windows PowerShell 沒有 `$(...)` 管線與 `curl` 的這些寫法時，可以改用 Git Bash 執行上面的指令。
- staging 或 PR 預覽要練習時，在第 2、4 步加 `--env staging`（或 `--name tku-bridge-table-pr-<號>`），第 3 步換成那個環境的網址。
- **Cloudflare 帳號本身一定要開兩步驟驗證**：這個救援等於信任能登入 Cloudflare 帳號的人。

## 4.16 Google 登入（`e1-t31`）

Google 是**綁在既有帳號上的另一種登入方式**（ARCHITECTURE.md §5.2）：社員在「我的帳號」輸入密碼後綁定，之後可以按「用 Google 登入」（淡江牌桌與淡江橋館都有）。帳號名稱與顯示名稱不變；開了兩步驟登入的帳號（管理員一定有）用 Google 登入後還是要輸入驗證碼。新的人可以「用 Google 申請加入」，但照樣要選帳號名稱與密碼、填邀請碼，等管理員核准。**沒設定也能部署**：兩個 secret 都設才會打開，否則登入頁與「我的帳號」都沒有 Google。

### 啟用（只做一次，社長用自己的 Google 帳號）

1. 到 <https://console.cloud.google.com/>，上方選專案 →「新增專案」，名稱例如 `TKU BridgeTable`（不用綁信用卡；Google 登入免費）。
2. 左側選單 →「API 和服務」→「OAuth 同意畫面」（新版叫 **Google Auth Platform**）→「開始」：
   - 應用程式名稱 `淡江牌桌`、使用者支援電子郵件填自己的 Gmail；目標對象選 **外部**；聯絡資訊填自己的 Gmail；同意政策後建立。
   - 「品牌塑造」可以加首頁 `https://tku-bridge-table.genelee-pro.workers.dev`、隱私權政策 `…/privacy`、服務條款 `…/terms`；**授權網域**加 `genelee-pro.workers.dev` 與 `vercel.app`（Google 不接受 `workers.dev`／`vercel.app` 這類公用網域時可以留空，只用到 `openid email profile` 時不影響登入）。
   - 「資料存取」（範圍）只要 `openid`、`.../auth/userinfo.email`、`.../auth/userinfo.profile`，這三個不用 Google 審查。
   - 「目標對象」→ **發布應用程式**（改成「實際運作中」）。停在「測試中」時只有列在測試使用者裡的 Gmail 能登入，而且 7 天就要重新同意。
3. 「用戶端」（舊版是「憑證」→「建立憑證」→「OAuth 用戶端 ID」）→ 應用程式類型 **網頁應用程式**，名稱 `淡江牌桌（正式站）`：
   - **已授權的 JavaScript 來源**：不用填（流程在伺服器，沒有在頁面裡呼叫 Google 的 script）。
   - **已授權的重新導向 URI**（要一字不差，包括 `https`、沒有結尾的 `/`）：

     ```
     https://tku-bridge-table.genelee-pro.workers.dev/api/auth/google/callback
     https://tku-bridge-hall.vercel.app/api/auth/google/callback
     ```

     第二個是淡江橋館：橋館的 `/api/*` 由 Vercel 轉到牌桌的 Worker，cookie 才會留在橋館自己的網域（跟密碼登入一樣，兩站各自登入）。以後換成社團的網域時，在這裡加上新網域的 `…/api/auth/google/callback`，並改 `shared/book-site.ts` 的 `BOOK_SITE`（橋館的網域）。
   - 建立後複製**用戶端 ID**（`…apps.googleusercontent.com`）與**用戶端密鑰**（`GOCSPX-…`）。
4. 設定 Worker（正式站）：

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID        # 貼上用戶端 ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET    # 貼上用戶端密鑰
   ```

5. 檢查：`curl -s https://tku-bridge-table.genelee-pro.workers.dev/api/auth/google` 回 `{"enabled":true}`；用密碼登入 →「我的帳號」→「Google 登入」→ 輸入密碼 →「綁定 Google 帳號」→ 選 Google 帳號 → 回到「我的帳號」顯示「已綁定：…」。登出後按「用 Google 登入」：社長有開兩步驟登入，會再問驗證碼。橋館的登入頁也試一次（橋館的 PR 部署之後）。

- **staging**：另建一個 OAuth 用戶端（或在同一個用戶端加 URI）`https://tku-bridge-table-staging.genelee-pro.workers.dev/api/auth/google/callback`，用 `--name tku-bridge-table-staging` 設那兩個 secret。staging 不支援橋館（橋館的 `/api` 只轉到正式站）。
- **PR 預覽沒有 Google 登入**：每個 PR 的網址都不同（`tku-bridge-table-pr-<號>`），Google 只接受事先登記、一字不差的重新導向 URI，不能用萬用字元；而且預覽的 Worker 不會拿到這兩個 secret，所以預覽站自動關閉（看不到按鈕）。要測流程就在 staging 測。橋館的 Vercel 預覽也一樣：頁面送出的網站不是正式的橋館網址，Worker 回 `googleOff`。
- **本機**：要試的話在同一個用戶端加 `http://localhost:5173/api/auth/google/callback`（橋館的開發伺服器再加 `http://localhost:5174/...`），把兩個值放 `.dev.vars`（不要 commit）。
- **CSP 不用改**：整頁導向到 Google 再導回來，不載入 Google 的 script 或 iframe（docs/SECURITY.md §2）。
- **關掉**：`npx wrangler secret delete GOOGLE_CLIENT_SECRET`。綁定留在帳號裡，重新打開後照樣能用；關掉期間大家用密碼登入。
- **用戶端密鑰外洩時**：在 Google Cloud 的用戶端頁面「新增密鑰」→ 用 `wrangler secret put GOOGLE_CLIENT_SECRET` 換上新的 → 停用舊的。
- 日誌：`oauthSignIn`、`oauthLinked`、`oauthUnlinked`、`oauthFailed`，都帶 `provider: 'google'`（LINE 是 `'line'`，§4.18）（`oauthFailed` 的 `reason`：`state` 是 cookie 不見或過期、`denied` 是在 Google 按了取消、`exchange` 是 Google 拒絕 code（常見原因：重新導向 URI 沒登記或密鑰錯）、`token` 是 ID token 檢查沒過）。

## 4.17 PWA 推播（`e1-t28`）

社員在「我的帳號」→「推播通知」按「在這台裝置開啟推播」，之後**沒開著網頁時**，通知中心的每則新通知（挑戰邀請、牌桌邀請、隊制賽、討論區回覆…）也會出現在手機或電腦的系統通知裡，點了直接到對應的頁面。每台裝置各自開；要推哪幾類可以勾選（「關注的人上線」預設不推）。**沒設定也能部署**：三個 secret 都設才會打開，否則「我的帳號」沒有這張卡片。不用申請任何帳號，也不用付費：推播走各瀏覽器自己的推播服務（Chrome／Edge／Android 是 Google FCM、Firefox 是 Mozilla、Safari 是 Apple），用一對自己產生的 VAPID 金鑰辨認我們的網站。

### 啟用（只做一次）

1. 產生金鑰（本機，在專案資料夾）：

   ```bash
   npm run vapid
   ```

   會印出兩行 `VAPID_PUBLIC_KEY=…`、`VAPID_PRIVATE_KEY=…`（不會寫進任何檔案）。沒有專案的電腦也可以用 Node 22 以上的一行指令：

   ```bash
   node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']).then(async k=>{console.log('VAPID_PUBLIC_KEY='+Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64url'));console.log('VAPID_PRIVATE_KEY='+(await crypto.subtle.exportKey('jwk',k.privateKey)).d)})"
   ```

2. 設定 Worker（正式站），每個指令貼上對應的值：

   ```bash
   npx wrangler secret put VAPID_PUBLIC_KEY      # 貼上 VAPID_PUBLIC_KEY= 後面那串
   npx wrangler secret put VAPID_PRIVATE_KEY     # 貼上 VAPID_PRIVATE_KEY= 後面那串
   npx wrangler secret put VAPID_SUBJECT         # 例如 mailto:社長的 Email（推播服務聯絡用）
   ```

   `VAPID_SUBJECT` 是推播服務（Google、Mozilla、Apple）有問題時聯絡的方式，**一定要 `mailto:` 或 `https:` 開頭**，否則視為沒設定。私鑰只放 secret，不要存進檔案或貼到聊天室；印出來的那兩行用完就關掉終端機。
3. 檢查：用手機或電腦登入 →「我的帳號」→「推播通知」→「在這台裝置開啟推播」→ 瀏覽器問要不要允許通知，按允許 → 下面的裝置列表出現這台 →「傳送測試通知」，幾秒內收到「推播通知設定好了…」。再關掉網頁，請另一位社員邀請你參加挑戰，手機應該跳出通知，點了到挑戰頁。
4. **iPhone 與 iPad**：只有 iOS 16.4 以上、而且要先在 Safari 按「分享」→「加入主畫面」，**從主畫面的圖示打開**淡江牌桌，才能開啟推播（Apple 的限制，在 Safari 分頁裡不行）。卡片上會說明。

- **staging**：另產生一對金鑰（或用同一對），用 `--name tku-bridge-table-staging` 設那三個 secret。
- **PR 預覽沒有推播**：預覽的 Worker 拿不到這三個 secret，自動關閉。要測就在 staging 測。
- **本機**：放 `.dev.vars`（不要 commit）。`npm run dev` 不會自動註冊 service worker，按「開啟推播」時才註冊；Chrome 允許 `localhost` 用推播。
- **CSP 不用改**：訂閱是瀏覽器內建的 `pushManager`，送推播是伺服器對推播服務的請求，頁面不連外部網址（docs/SECURITY.md §2）。
- **關掉**：`npx wrangler secret delete VAPID_SUBJECT`（刪任一個就關）。社員的訂閱留在儲存裡，重新設回**同一對金鑰**就恢復；換了新的一對，舊訂閱推不出去（推播服務會拒絕），社員要在「我的帳號」重新開啟一次。
- **金鑰外洩時**：用 `npm run vapid` 產生新的一對、`wrangler secret put` 換上；請社員重新開啟推播（舊訂閱會在推播失敗時被刪掉或留著不再有效）。
- 日誌：`push`（`sent` 送出幾則、`failed` 失敗幾則與 `statuses` 推播服務回的狀態碼、`removed` 因為 404／410 刪掉幾個失效的訂閱；不記是誰）。`statuses` 裡常見的 `403`／`401` 是金鑰換過或 `VAPID_SUBJECT` 格式不對，`413` 是內容太長（不應該發生），`429` 是推播服務限流。
- 額度：每則推播是社團 Durable Object 對推播服務的一個 `fetch`，在 Durable Object 裡做（不佔 Worker 每次請求的 10 ms CPU）；加密每台裝置約 1 ms 以內。一般一則通知只給一兩個人，每週挑戰給全社團也只是幾十個。

## 4.18 LINE 登入（`e1-t32`）

跟 Google 登入（§4.16）是同一套：LINE 是綁在既有帳號上的**另一種登入方式**，綁定要輸入密碼、用 LINE 申請仍要選帳號名稱、設密碼、等管理員核准（LINE 的名字只預先填入顯示名稱），開了兩步驟登入的帳號用 LINE 登入一樣要輸入驗證碼。只用 LINE Login v2.1 的 `openid profile`，**不要求 Email**（要 Email 得向 LINE 申請審核，我們也用不到：認人只用 ID token 的 `sub`）。`LINE_CHANNEL_ID` 與 `LINE_CHANNEL_SECRET` 兩個 Worker secret **都設**才開；PR 預覽不會拿到，所以預覽站沒有 LINE 登入。

### 啟用（只做一次，社長用自己的 LINE 帳號）

LINE Developers 主控台只有英文與日文介面，下面用英文介面的名稱，括號裡是說明。

1. 到 <https://developers.line.biz/console/>，按 **Log in with LINE account**（用自己的 LINE 帳號登入，手機 LINE 會跳出確認）。第一次進來要填 **Developer name**（開發者名稱，填自己的名字）與 Email、同意 **LINE Developers Agreement** 後 **Create my account**。
2. **Providers** → **Create**（建立「提供者」：LINE 同意畫面上顯示的服務提供者）→ **Provider name** 填 `淡江橋藝社` → **Create**。
3. 在這個 provider 裡選 **Create a new channel** → **LINE Login**（不是 Messaging API），填：
   - **Region to provide the service**（服務地區）：`Taiwan`
   - **Company or owner's country or region**（公司或擁有者所在地）：`Taiwan`
   - **Channel name**（頻道名稱，登入時 LINE 顯示給使用者看）：`淡江牌桌`（名稱裡不能有「LINE」）
   - **Channel description**（說明）：`淡江橋藝社的線上牌桌與橋館`
   - **App types**（應用程式類型）：只勾 **Web app**
   - **Email address**（LINE 用來聯絡開發者的信箱）：自己的 Email
   - **Privacy policy URL**／**Terms of use URL**（選填）：`https://tku-bridge-table.genelee-pro.workers.dev/privacy`、`…/terms`
   - 勾選同意 **LINE Developers Agreement** 等條款 → **Create**
4. 頻道的 **Basic settings** 分頁：複製 **Channel ID**（一串數字）與 **Channel secret**（按 **Issue**／顯示後複製的 32 字元英數）。**OpenID Connect** 那一欄的 **Email address permission** 不要申請。
5. **LINE Login** 分頁 → **Callback URL** → **Edit**，一行一個（要一字不差，包括 `https`、沒有結尾的 `/`）→ **Update**：

   ```
   https://tku-bridge-table.genelee-pro.workers.dev/api/auth/line/callback
   https://tku-bridge-hall.vercel.app/api/auth/line/callback
   ```

   第二個是淡江橋館：橋館的 `/api/*` 由 Vercel 轉到牌桌的 Worker，cookie 才會留在橋館自己的網域。以後換成社團的網域時，在這裡加上新網域的 `…/api/auth/line/callback`。同一頁的 **Use LINE Login in your mobile app**、**Email address permission** 都不用開；**Linked LINE Official Account**（加官方帳號好友的提示）留空。
6. **公開頻道**：頻道名稱旁邊的狀態是 **Developing**（開發中，只有頻道的管理員與 **Roles** 裡加的測試者能登入）→ 按 **Developing** → **Publish**（公開）→ 確認。沒有公開的話社員用 LINE 登入會失敗（`lineFailed`，日誌 `reason: 'denied'`）。
7. 設定 Worker（正式站）：

   ```bash
   npx wrangler secret put LINE_CHANNEL_ID        # 貼上 Channel ID
   npx wrangler secret put LINE_CHANNEL_SECRET    # 貼上 Channel secret
   ```

8. 檢查：`curl -s https://tku-bridge-table.genelee-pro.workers.dev/api/auth/line` 回 `{"enabled":true}`；用密碼登入 →「我的帳號」→「LINE 登入」→ 輸入密碼 →「綁定 LINE 帳號」→ LINE 的同意畫面按「許可」→ 回到「我的帳號」顯示「已綁定：（你的 LINE 名字）」。登出後按「用 LINE 登入」：社長有開兩步驟登入，會再問驗證碼。手機上會直接跳到 LINE App 確認（或電腦版用 QR code 登入）。

- **staging**：在同一個頻道的 Callback URL 加 `https://tku-bridge-table-staging.genelee-pro.workers.dev/api/auth/line/callback`，用 `--name tku-bridge-table-staging` 設那兩個 secret。staging 不支援橋館。
- **PR 預覽沒有 LINE 登入**：預覽的網址每次都不同，LINE 只接受登記過的 Callback URL；預覽的 Worker 也不會拿到這兩個 secret，所以預覽站自動關閉（看不到按鈕）。橋館的 Vercel 預覽也一樣回 `lineOff`。
- **本機**：在 Callback URL 加 `http://localhost:5173/api/auth/line/callback`，把兩個值放 `.dev.vars`（不要 commit）。
- **ID token 的驗證**：LINE 網頁登入的 ID token 用 Channel secret 以 HS256 簽章，伺服器每次都驗（一次 HMAC，免費方案的 10 ms CPU 綽綽有餘），再檢查 `iss`（`https://access.line.me`）、`aud`（Channel ID）、`exp`、`iat`、`nonce`（`worker/line.ts`）。
- **CSP 不用改**：整頁導向到 `access.line.me` 再導回來，LINE 的 logo 是頁面裡的 SVG，不載入 LINE 的 script 或圖片（docs/SECURITY.md §2）。
- **關掉**：`npx wrangler secret delete LINE_CHANNEL_SECRET`。綁定留在帳號裡，重新打開後照樣能用。
- **Channel secret 外洩時**：**Basic settings** → **Channel secret** 的 **Issue**（重新發行）→ 用 `wrangler secret put LINE_CHANNEL_SECRET` 換上新的（舊的立刻失效，換上前 LINE 登入會失敗）。
- 日誌：與 Google 相同的 `oauthSignIn`、`oauthLinked`、`oauthUnlinked`、`oauthFailed`，`provider: 'line'`（`reason` 同 §4.16；`exchange` 也包括 ID token 的簽章不對，常見原因是 Channel secret 貼錯）。

## 4.19 多社團的隔離（`e12-t03`，2026-11-04）

社團物件之外的共用資源（牌桌與比賽的物件、D1 紀錄副本、R2 的圖片與備份、邊緣通行證、日誌）都帶社團，規則見 `ARCHITECTURE.md` §1「多社團的隔離」。淡江的名稱與路徑一律不變，**正式站不用搬資料、不用設任何東西**。

### 部署這個版本時會自動發生的事

1. **D1 紀錄副本重填一次**（`REPLICA_VERSION` 3）：社團的物件載入後，先把 D1 裡沒有 `club_id` 的舊表刪掉、照新格式重建，再從社團的紀錄重填（每秒 20 副，一萬副約 8–10 分鐘）。填完之前紀錄頁由社團回答，使用者看不出來；Logs 有 `{"event":"replica","step":"fill","ok":true,"club":"tku"}` 就是填完了。檢查方式同 §4.5（指令已帶 `club_id`）。
2. **邊緣通行證換一次**：舊的通行證（不含社團）不再接受，社團下一次回答時發新的；這十分鐘內 Worker 多問社團幾次，不影響使用。
3. **日誌多一個欄位** `club`（淡江是 `tku`），可以在 Workers Logs 依社團篩選。
4. 圖片的網址、R2 裡的 `daily/…`、`post/…`、`ebook/…`、牌桌與挑戰物件的名稱都**跟以前一樣**。

### 退回舊版時

舊版 Worker 讀寫新的 D1 表也正常（`club_id` 預設 `tku`），但舊版的 `REPLICA_VERSION` 是 2，會再重填一次；通行證也會再換一次。都不用手動處理。

### 試第二個社團（只在 staging）

Worker 變數 `CLUBS`（逗號分隔的社團 id，小寫英數與 `-`）讓 Worker 多服務幾個社團：請求帶 `X-Club-Id: <id>`（WebSocket 用 `?club=<id>`）就到那個社團自己的物件。**正式社團一律走申請與核准（§4.20），`CLUBS` 只給開發與 staging**：列出的社團不經名冊就服務，但從 `e12-t06` 起**沒有人會因為第一個註冊而變成管理員**，所以單靠 `CLUBS` 開的社團沒有管理員；要管理員就在 staging 也設 `PLATFORM_OWNER`，用申請表申請一個社團（代號不能跟 `CLUBS` 裡的相同）再核准。新社團的牌桌在 `https://<網域>/c/<代號>/`（`e12-t04`，見下一節）。其他社團的 R2 檔案與備份在 `clubs/<id>/` 底下；`INVITE_CODE`、Google／LINE 登入只給淡江。

### 社團網址、登入範圍與跨社團大廳（`e12-t04`、`e12-t07`，2026-11-04）

規則見 `ARCHITECTURE.md` §1「社團網址與登入範圍」「跨社團大廳」、`docs/SECURITY.md`「社團與 cookie」。**淡江什麼都不變**：網址、cookie 名稱（`tbt_session`、`tbt_pass`、`tbt_google`、`tbt_line`、`tbt_device`）、信件與推播的連結、Google／LINE 的回呼網址都跟以前一樣，部署後沒有人被登出；`/c/tku/…` 會換成原本的網址。

- **其他社團**的網址是 `/c/<id>/…`，cookie 是 `tbt_session_<id>`、`tbt_pass_<id>`，同一個瀏覽器可以同時登入淡江與那個社團。
- **跨社團大廳**預設關：社團的管理員在管理頁「功能旗標」把「跨社團大廳」（`publicLobby`）打開才加入；有旗標的社員在頁首「其他社團」看別的社團開放的牌桌（只能觀看），也能把自己的公開桌設成「開放其他社團觀看」。只有一個社團時這頁是空的。
- **給其他社團開 Google／LINE 登入**（目前沒有，只給淡江）：那個社團的回呼網址是 `https://<網域>/api/auth/google/callback?club=<id>`（LINE 同樣加 `?club=<id>`），要先加到 Google Cloud 的「已授權的重新導向 URI」與 LINE Developers 的 Callback URL（§4.16、§4.18），再改 `worker/club.ts` 建構子裡只給淡江的 `google`／`line`。提供者若不接受帶 query 的回呼網址，要改成每個社團一條路徑，屆時再決定。
- **平台經營者的權杖** `BOOK_SEED_TOKEN`、`BOOK_EXPORT_TOKEN`、`TWO_FACTOR_RESET_TOKEN` 維持全站一套，只給能操作 Cloudflare 帳號的人（社長），對請求所指的社團有效（`X-Club-Id`，沒帶是淡江）；不要交給其他社團的管理員。

## 4.20 平台管理員與開設社團（`e12-t05`、`e12-t06`，2026-11-04）

平台管理員只有社長一人：Worker secret `PLATFORM_OWNER` 指名的**淡江帳號**（ARCHITECTURE.md §1「平台與社團的申請」）。沒設時沒有平台後台，申請表也關著（顯示「目前不開放申請新社團」）；淡江本身完全不受影響。

### 社長設定自己為平台管理員（一次）

1. 用自己的淡江管理員帳號登入淡江牌桌，在「我的帳號」**開啟兩步驟登入**（沒開的話平台後台回 `platformNeedsTwoFactor`）。
2. 找到自己的 user id：登入狀態下打開 `https://<網域>/api/me`，複製 `"id"` 的值（8 碼左右的英數字）。
3. 設 secret（正式站；staging 加 `--env staging`）：
   ```bash
   npx wrangler secret put PLATFORM_OWNER   # 貼上第 2 步的 id
   ```
   secret 設好就生效，不必重新部署。頁首出現「平台後台」（`/platform`）。
4. 換人或停用：`npx wrangler secret put PLATFORM_OWNER` 換成別的 id，或 `npx wrangler secret delete PLATFORM_OWNER`（後台與申請表一起關掉，已開通的社團照常運作）。

### 審核申請

- 社團幹部在 `https://<網域>/clubs/apply` 填申請（不必登入）：社團名稱、社團代號（網址會用，之後不能改）、學校或單位、聯絡 Email、理由、**社團 Logo（選填）**，以及**新社團管理員的帳號與密碼**（跟淡江帳號無關）。同一個網路一小時 3 份、同時最多 50 份待審；有設 Turnstile（§4.13）時要過。
- 社長在「平台後台」看申請：**核准並開通**＝新社團馬上建立、申請人用申請時的帳號密碼就是它的第一位管理員（他要先開兩步驟登入才能用管理功能，邀請碼與人數上限在他自己的管理頁設）；**退回**可以寫原因。有設 Resend（§4.14）時申請人會收到「已收到」「通過（附登入網址 `/c/<代號>`）」「退回（附原因）」三種信；沒設就不寄，社長要自己通知。
- 新社團的網址與登入頁是 `/c/<代號>/`（`e12-t04`），核准信裡的連結就是它。
- **Logo**（AC-12.2）：申請附的 Logo 在後台的申請上看得到（只有社長看得到），核准時跟著開通，退回或核准後就從淡江的物件刪掉。開通後社團的管理員在自己管理頁的「社團 Logo」上傳、更換或移除（要先開兩步驟登入）；淡江的管理頁沒有這一項，宮燈不換。Logo 存在社團自己的物件（`meta:logo`，最多 128 KB），不用 R2、不用新的 binding，staging 與 PR 預覽照樣能用。換了 Logo 後社員的頁首馬上換，已加到主畫面的 App 圖示要等手機重新讀 manifest（最多幾天，看系統）。
- 名冊存在淡江的物件裡，**核准後不必重新部署**；其他 Worker 最多 30 秒後也認得新社團。

### 暫停與恢復

- 後台每個社團有「暫停」（可寫原因）：那個社團的所有社員立刻被登出、連線中斷，API 與連線回「這個社團已被平台暫停使用」；**資料全部保留**，每日備份照常。「恢復使用」後社員重新登入即可。淡江不能暫停。
- 每個動作（核准、退回、暫停、恢復）都記在淡江的稽核紀錄（`platform:approve`、`platform:reject`、`platform:suspend`、`platform:unsuspend`），淡江橋館管理頁看得到。社團管理員換或移除 Logo 記在**那個社團**的稽核紀錄（`club:logo`、`club:logoClear`）。

### 用量

後台列出每個社團的社員數、管理員、開著的桌、牌局數、Durable Object 儲存、R2 圖片與電子書、R2 備份、D1 紀錄副本的列數，以及全平台合計。R2（10 GB）、D1（5 GB）、Durable Object（5 GB）的免費額度是整個 Cloudflare 帳號共用的，看合計（§5）。數字是粗估：儲存大小是執行環境回報的，R2 圖片是社團自己記的帳。

### 還原與退回

- 還原淡江的備份（§4.4）**不會**改動名冊與申請（`platform:` 在備份裡，但還原時不寫也不刪）；還原別的社團的備份也不會改變它的暫停狀態（存在它自己的 `meta:club`，不在備份裡）。
- 退回到沒有平台功能的舊版 Worker：已開通的社團不在 `CLUBS` 裡，就變成「找不到這個社團」（資料都還在它的物件裡）；回到新版就恢復。要讓舊版也服務它們，暫時把代號加進 `CLUBS`。

## 4.21 官網、SEO 與之後買網域（`e12-t13`、`e12-t14`，2026-11-07）

**現況**（2026-12-14 起）：正式站掛上自訂網域 `https://bridgetable.genelee.dev`（`wrangler.jsonc` 的 `routes`，`custom_domain`；staging 與預覽明寫 `routes: []`），`SITE_URL` 已改成它；舊網址 `https://tku-bridge-table.genelee-pro.workers.dev` 保留、照常可用。下面「買了網域之後」的第 1、2 步已由 PR 完成（網域由 wrangler 部署時建立，不用進儀表板），第 3–5 步仍要擁有者做。CI 的 `CLOUDFLARE_API_TOKEN` 要能管 `genelee.dev` zone（Zone → Workers Routes：Edit）。橋館的自訂網域 `https://bridgehall.genelee.dev` 也在 `shared/book-site.ts` 的 `BOOK_SITES`，`oauthSite` 接受它，Google／LINE 也要登記它的回呼網址。以前的說明：正式站的網址就是 `workers.dev`。所有 canonical、分享預覽圖、`robots.txt`、`sitemap.xml` 的網址都來自 `shared/site.ts` 的 `SITE_URL` 這一行（build 時寫進檔案，`scripts/seo.ts`）。

**爬蟲收到什麼**（`curl -s https://<網站>/about | head -40`）：`/about`、`/clubs/apply`、`/privacy`、`/terms` 是 build 時做的靜態檔，有自己的標題、描述、canonical、Open Graph 與 Twitter card；`/about` 另外帶整頁的英文內容。其他路徑（包括根目錄 `/`）拿到 `index.html`，`<meta name="robots" content="noindex">`；`/share/*` 再加 `X-Robots-Tag: noindex`。`robots.txt` 故意不擋私人頁：爬蟲要讀得到頁面才看得到 `noindex`。staging 與 PR 預覽（build 時有 `CLOUDFLARE_ENV`）的 `robots.txt` 是 `Disallow: /`，公開頁也 `noindex`。頁面都不經過 Worker，不佔 10 ms CPU，也不用付費功能。

**檢查**：`npm run build && npx vite preview`（`npm run dev` 不套用 `_headers`，也沒有這些靜態頁），再 `curl -sD - -o /dev/null <預覽站>/share/x | grep -i x-robots`。

**買了網域之後**，照順序：

1. Cloudflare Dashboard → Workers → `tku-bridge-table` → Settings → Domains & Routes 加 Custom Domain。**先留著 `workers.dev`**，不要關。
2. 把 `shared/site.ts` 的 `SITE_URL` 改成新網址，走 PR 部署。只有這一行，測試會確認其他地方都跟著變。
3. Google 與 LINE 登入的後台各加一組新回呼網址（`https://<新網域>/api/auth/google/callback`、`…/line/callback`，§4.16、§4.18），並更新首頁、隱私權政策、條款的網址；Worker 的 `oauthSite` 只接受本站網址，部署後用新網域登入試一次。
4. Google Search Console 驗證新網域、提交 `https://<新網域>/sitemap.xml`。
5. 寄信的 `MAIL_FROM`：Resend 驗證新網域後改成新網域的地址（§4.14）。

**要先想清楚的事**：cookie 與瀏覽器的設定都綁在網址上，所以**社員第一次開新網域時要重新登入**，手機主畫面上的 App 也要重新加。舊網址的 session 不受影響，仍然能用。要不要把舊網址轉到新網址、什麼時候轉，是社長的決定，這個 PR 沒做。

## 4.22 TKU Arcade 的登入交接（`e1-t37`，2026-11-09）

姊妹站 TKU Arcade（另一個 repo `GeneCLee6/TKU-Arcade`、另一個 Worker `tku-arcade`）讓淡江的社員用這裡的帳號登入：這裡簽一個 5 分鐘的 token，TKU Arcade 驗簽後發自己的 session（ARCHITECTURE.md §5.2「TKU Arcade 的登入交接」）。**預設關閉**：沒設 secret 時 `GET /api/arcade/login` 回 404 `arcadeLoginOff`，什麼都不會發生。

- `ARCADE_ORIGINS`（var，已經寫在 `wrangler.jsonc` 頂層）：TKU Arcade 的正式站（`https://arcade.genelee.dev` 與舊的 workers.dev 兩個）與 PR 預覽。換網址或買了網域就改這一行，走 PR。staging 與預覽沒有。
- `ARCADE_LOGIN_SECRET`（Worker secret，至少 32 字）：**跟 TKU Arcade 的 `AUTH_SHARED_SECRET` 同一個值**。

**打開**（兩邊用同一個值；值不要貼進聊天、issue 或 PR）：

```sh
# 產生一個 256 bit 的值（只在自己的終端機）
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npx wrangler secret put ARCADE_LOGIN_SECRET            # 牌桌正式站（互動貼上）
# TKU Arcade 那邊的步驟在它的 DEPLOY.md「選用登入」
```

先設這邊、再設 TKU Arcade；TKU Arcade 沒設之前它的登入按鈕不會出現。檢查：已登入的瀏覽器開 `https://<牌桌>/api/arcade/login?return_to=https%3A%2F%2Ftku-arcade.genelee-pro.workers.dev%2F&state=abcdefghijklmnop1234`，應該轉到 TKU Arcade、網址後面帶 `#overtrick_token=`（TKU Arcade 會因為 `state` 不是它發的而拒絕，這樣就對了）；Workers Logs 搜尋 `arcadeToken`。

**換金鑰**：產生新值 → 這邊 `wrangler secret put ARCADE_LOGIN_SECRET` → TKU Arcade 那邊 `wrangler secret put AUTH_SHARED_SECRET`，兩個指令之間（約一分鐘）登入會失敗，已經登入 TKU Arcade 的人照樣在（換金鑰會讓 TKU Arcade 的 session 全部失效，看它的文件）。**關掉**：`npx wrangler secret delete ARCADE_LOGIN_SECRET`。

**不要**把這個 secret 設在 staging 或 PR 預覽：要測就在 TKU Arcade 的預覽用隨機的測試值，自己簽 token（TKU Arcade 的 DEPLOY.md 有步驟），不必動這裡。

## 5. 費用與限制

- Workers 免費方案：每天 10 萬次請求；WebSocket 訊息以 20:1 計算，一個晚上打牌遠低於上限。
- SQLite Durable Object 免費方案：5 GB 儲存；一副打完的牌紀錄約 6.5 KB（2026-11-07 量的，含動作事件），連同摘要與索引約 9 KB，約可存 55 萬副。紀錄列表一次只讀 50 筆，資料再多也不會變慢。
- 密碼雜湊使用 100,000 次 PBKDF2-SHA-256（`worker/auth.ts`，`e11-t30`；Cloudflare 的 PBKDF2 最多只收 100,000 次）。一次約 12 ms CPU，在社團的 Durable Object 裡算（不是 Worker 每次請求的 10 ms），登入有次數限制。2026-10-30 之前的帳號是 50,000 次，下次登入時自動升級。
- Resend 免費方案：每月 3,000 封、每天 100 封，只寄 Email 驗證與重設密碼的信（§4.14）；每個帳號 10 分鐘最多 1 封（一次可以 3 封）。
- Browser Run 免費方案：每天 10 分鐘瀏覽器時間，只用在橋館的制度卡 PDF（§4.11）。
- D1 免費方案：每天讀 500 萬列、寫 10 萬列，全部 5 GB。紀錄索引的副本每副約寫 14 列，一天約 7,000 副才到上限（§4.5、`ARCHITECTURE.md` §5.12）。
