# Hướng dẫn chạy Frontend trên Vercel & dùng VPS làm Database

Thông tin VPS lưu dữ liệu:
- **Hostname**: `trung22121995`
- **IP**: `160.30.157.77`

Ứng dụng đã có sẵn proxy `/api/state` trên Vercel để kết nối server-to-server tới VPS (tránh lỗi Mixed Content HTTPS/HTTP và CORS trên trình duyệt), kèm mã bảo vệ `API_TOKEN`.

---

## Phần 1: Cài máy chủ Database trên VPS (`160.30.157.77`)

### Bước 1: Tạo thư mục & cài Node.js 22
```bash
ssh root@160.30.157.77
sudo mkdir -p /opt/medslot-db/data
cd /opt/medslot-db

# Nếu VPS chưa có Node.js 22:
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

### Bước 2: Chép `server.ts` lên VPS & cài 2 gói tối thiểu
Từ máy tính của bạn, chỉ cần gửi đúng 1 tệp `server.ts` lên VPS:
```bash
scp server.ts root@160.30.157.77:/opt/medslot-db/
```

Sau đó trên VPS chạy:
```bash
cd /opt/medslot-db
npm init -y
npm pkg set type=module
npm install express dotenv
```

### Bước 3: Tạo file `.env` chứa mã bảo vệ (token)
Tạo 1 chuỗi bí mật ngẫu nhiên rồi lưu vào `.env`:
```bash
TOKEN=$(openssl rand -hex 24)
cat <<EOF > /opt/medslot-db/.env
PORT=3000
API_ONLY=true
DATA_DIR=/opt/medslot-db/data
API_TOKEN=${TOKEN}
EOF

echo "Lưu lại mã này để dán lên Vercel: ${TOKEN}"
```

### Bước 4: Chạy nền bằng PM2 & mở cổng 3000
```bash
sudo npm install -g pm2
pm2 start node --name medslot-db -- /opt/medslot-db/server.ts
pm2 save
pm2 startup

# Mở cổng 3000 trên tường lửa VPS:
sudo ufw allow 3000/tcp
```

Kiểm tra VPS hoạt động:
```bash
curl http://160.30.157.77:3000/api/health
# Kết quả: {"ok":true}
```

---

## Phần 2: Cấu hình trên Vercel

1. Đẩy mã nguồn dự án lên GitHub rồi Import vào **Vercel** (hoặc dùng `vercel` CLI).
2. Vào **Project Settings → Environment Variables**, thêm 2 biến:
   - `VPS_API_URL` = `http://160.30.157.77:3000`
   - `VPS_API_TOKEN` = `<đúng chuỗi TOKEN bạn vừa tạo ở Bước 3>`
3. Bấm **Redeploy** trên Vercel.

Từ giờ toàn bộ dữ liệu trên web Vercel sẽ được đọc và ghi trực tiếp vào tệp `/opt/medslot-db/data/medslot-db.json` trên VPS của bạn.
