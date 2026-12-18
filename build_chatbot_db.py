import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
NOVEL_DIR = ROOT / "tieu-thuyet" / "phan"
HOANG_TO_DIR = ROOT / "hoang-to" / "phan"
WEB_DATA_DIR = Path(__file__).resolve().parent / "data"

CH_SPLIT_PAT = re.compile(r"^##\s+Chương\s+(\d+)\s*[:：\-—]\s*(.+)$", re.MULTILINE)

# Curated deep profiles across all 3 novels + world rules
CURATED_TTTL = [
    {
        "id": "vuong-chieu-quan",
        "name": "Vương Chiêu Quân",
        "aliases": ["Chiêu Quân", "Vương tiểu hữu", "Vương huynh", "Vương sư đệ", "Vương minh chủ", "Vạn Cổ Đế Tôn"],
        "tier": "chinh",
        "category": "nhan-vat",
        "role": "Nhân vật chính · Thiên Mệnh Lữ Khách mang Thánh Linh Đạo Chủng",
        "realm": "Phàm Nhân → Vạn Cổ Đế Tôn (Bậc 16+)",
        "appearance": "Thay đổi 7 giai phục trang theo đạo cốt: (1) Thanh Sam Vải Thô (Phàm–Trúc Cơ); (2) Thanh Vân Huyền Bào (Kết Đan, Ch.145); (3) Bạch Ngọc Thanh Vân Tiên Bào + Thanh Ngọc Liên Quan (Nguyên Anh, Ch.248 — bảnh bao, uy nghi tiên phong đạo cốt); (4) Tử Lôi Huyền Thanh Trường Bào (Hóa Thần–Phản Hư, Ch.488); (5) Cửu Tiêu Kim Lôi Tiên Y (Độ Kiếp–Đại Thừa, Ch.831); (6) Thượng Thanh Tinh Hà Tiên Bào (Chân Tiên–Tiên Tôn, Ch.900); (7) Thánh Linh Hỗn Nguyên Đế Bào (Tiên Vương–Vạn Cổ Đế Tôn, Ch.1743–2000).",
        "info": "Xuất thân Phàm Thể mang Thánh Linh Đạo Chủng ẩn giấu tại Đại Sảnh Khởi Nguyên và Làng Hoa Thánh. Khí chất trầm tĩnh, trọng tình nghĩa, hành sự cẩn trọng mà quyết đoán, luôn giữ chiếc túi thơm Thanh Tâm Thảo của Tô Tiểu Mạch trên chuôi Thanh Phong Kiếm.",
        "journey": "Đi qua 20 Quyển (2.000 chương): từ Phàm Thể Luyện Khí đánh bại Hắc Thủy Bang, Mạc Vô Tâm, Lệ Vô Thanh; chinh phục 15 tầng Tháp Vô Cực diệt Hư Không Ma Vương; bước lên Thượng Giới kết giao thiên kiêu Bát Đại Gia Tộc, thu phục Dị Hỏa, dung hợp Lôi Kiếm Đạo; vượt Cửu Trùng Lôi Kiếp phi thăng Tiên Giới hội tụ Bộ Tứ Tru Tiên Kiếm; tiến quân Ngoại Giới phá Sáu Cổ Môn và Cấm Môn Thứ Bảy, đánh bại Thực Tâm Thiên Đạo Thể Lạc Uyên.",
        "ending": "Chứng đạo Vạn Cổ Đế Tôn (Bậc 16+), viết lại Công Ước Thánh Linh xóa bỏ Kỷ Nguyên Thanh Trừ, hồi sinh Tâm Đạo Thụ và Tam Giới. Thành thân cùng Tô Tiểu Mạch dưới tán Cây Hoa Thánh ở Ch.1997, rồi cùng nàng ngự kiếm bước qua Quy Khư Chi Môn tiến vào Đại Dương Chư Thiên ở Ch.2000.",
        "chapters": [1, 11, 72, 94, 145, 248, 400, 488, 785, 831, 900, 1743, 1965, 1997, 2000],
    },
    {
        "id": "to-tieu-mach",
        "name": "Tô Tiểu Mạch",
        "aliases": ["Tiểu Mạch", "Tô cô nương", "Tiểu Mạch muội", "Tỷ tỷ Tiểu Mạch"],
        "tier": "chinh",
        "category": "nhan-vat",
        "role": "Đạo lữ duy nhất (Đơn nữ chủ) · Truyền nhân Cửu Phẩm Đan Đế Dược Trần Tử",
        "realm": "Luyện Khí → Đan Đế (Tiên Đế Cảnh Hậu Phương)",
        "appearance": "Thiếu nữ Bách Thảo Cốc mặc váy xanh ngọc nhạt giản dị, vấn trâm gỗ hoa đào, đeo mặt dây chuyền lá Hoa Thánh; ngày đại hỷ Ch.1997 khoác hỷ phục tơ tuyết đỏ rực cài đóa Hoa Thánh.",
        "info": "Đệ tử thiên tài Ngộ Tính 92 (Yêu Nghiệt) của Bạch Dược Trần tại Bách Thảo Cốc. Tính cách dịu dàng, hoạt bát nhưng nội tâm kiên cường, tinh thông y lý và đan đạo.",
        "journey": "Tương ngộ Vương Chiêu Quân ở Suối Nguồn Sinh Khí (Ch.31), cùng chàng phá vụ án đan độc, buộc túi thơm Thanh Tâm Thảo lên chuôi Thanh Phong Kiếm tại Cổng Tháp Vô Cực (Ch.100). Lên Thượng Giới đồng hành bóc trần Lục Vô Nhai (Ch.481, Q8), phi thăng Tiên Giới bái sư Cửu Phẩm Đan Đế Dược Trần Tử (Q12), giữ vững hậu phương đan dược qua chiến dịch Ngoại Giới.",
        "ending": "Cùng Vương Chiêu Quân cử hành Lễ Hợp Tịch Đạo Lữ dưới tán Cây Hoa Thánh nở hoa khắp trời (Ch.1997), buộc dải lụa đỏ đồng tâm và hợp nhất Chìa Khóa Giới Ngoại, song hành ngự kiếm qua Quy Khư Chi Môn (Ch.2000).",
        "chapters": [31, 53, 100, 145, 248, 481, 515, 900, 1744, 1997, 2000],
    },
    {
        "id": "tieu-thanh",
        "name": "Tiểu Thanh",
        "aliases": ["Thanh Long Tiểu Thanh", "Ấu Long Tiểu Thanh"],
        "tier": "chinh",
        "category": "nhan-vat",
        "role": "Thần thú hộ mệnh (Đông Phương Thanh Long)",
        "realm": "Ấu Long → Thánh Long / Trụ Cực Tiểu Vũ Trụ",
        "info": "Linh thú Thanh Long đồng hành cùng Vương Chiêu Quân từ thời Tháp Vô Cực. Tại Ch.223 hấp thu Vảy Nghịch Lân của Hồng Hoang Tổ Long Ngao Thương Khung nên huyết mạch lột xác rực rỡ.",
        "journey": "Sát cánh cùng Chiêu Quân từ Tầng 8 Tháp Vô Cực qua Thượng Giới, Tiên Giới và Ngoại Giới; khi Chiêu Quân chứng đạo Tiên Vương (Ch.1744), Tiểu Thanh quy vị trở thành trụ cột phương Đông trong Ngũ Thú Trấn Tứ Cực của Tiểu Vũ Trụ.",
        "ending": "Viên mãn quy vị trụ cột Đông Phương Thanh Long, bảo hộ vĩnh cửu Tiểu Vũ Trụ của Vương Chiêu Quân tiến vào Đại Dương Chư Thiên.",
        "chapters": [165, 223, 250, 331, 1200, 1744],
    },
    {
        "id": "a-moc",
        "name": "A Mộc",
        "aliases": ["Chàng tiều phu A Mộc", "A Mộc huynh"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Bằng hữu phàm trần đầu tiên · Anh hùng Làng Hoa Thánh (Hy sinh)",
        "realm": "Phàm Nhân (luyện Dưỡng Sinh Thổ Nạp)",
        "info": "Tiều phu chất phác, dũng cảm ở Làng Hoa Thánh, người đầu tiên kết giao huynh đệ không khinh miệt Phàm Thể của Vương Chiêu Quân.",
        "journey": "Âm thầm rèn thân theo bài Thổ Nạp Chiêu Quân để lại để bảo vệ dân làng. Bị tàn quân Huyết Sát Đường bắt làm con tin xuống đáy Địa Mạch Hắc Uyên.",
        "ending": "Hy sinh bi tráng tại Ch.93: tự cứa đứt dây trói, dùng thân phàm nhân lao ra chắn trọn mũi Huyết Sát Ma Đao Địa Phẩm thay Chiêu Quân và ghì chặt sống đao một nhịp thở. Cái chết của chàng đánh thức Kiếm Tâm Thông Minh giúp Chiêu Quân trảm Lệ Vô Thanh; bia mộ dựng trên Đồi Tưởng Niệm Làng Hoa Thánh (Ch.1997).",
        "chapters": [3, 6, 16, 40, 71, 91, 92, 93, 95, 1997],
    },
    {
        "id": "lam-thanh-huyen",
        "name": "Lâm Thanh Huyền",
        "aliases": ["Chưởng Môn Lâm Thanh Huyền", "Lâm Chưởng Môn"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Cố Chưởng Môn Thanh Phong Kiếm Phái (Hy sinh)",
        "realm": "Trúc Cơ Tứ Hỏa → Kim Đan Đỉnh Phong",
        "info": "Vị Chưởng Môn chính trực của Thanh Phong Kiếm Phái tại Hạ Giới, đã thu nhận và bảo hộ Chiêu Quân trước sự phản bội của Trương Hạc Niên.",
        "journey": "Chống lại sự vây ép của Huyết Sát Đường và Tần Gia tại Hạ Giới, truyền thụ mật pháp Thanh Phong Vấn Thiên cho đệ tử Tạ Trường Phong.",
        "ending": "Hy sinh tại Ch.245 trên đỉnh Thanh Phong Sơn: thiêu đốt toàn bộ Kim Đan và thọ nguyên còn lại hóa thành cột kiếm quang giữ chân Cửu U Ảnh Sứ Dạ Lệ trọn 30 nhịp thở để Chiêu Quân phá kén Kết Anh thành công. Môn hạ lập Kiếm Trủng tưởng niệm ở Ch.249.",
        "chapters": [44, 54, 57, 71, 232, 239, 245, 249, 1997],
    },
    {
        "id": "au-duong-lam",
        "name": "Âu Dương Lẫm",
        "aliases": ["Trưởng Làng Âu Dương Lẫm", "Aurellian", "Lão trưởng làng"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Trưởng Làng Hoa Thánh · Cựu Thị Vệ Nguyệt Thần Thủy Tổ (Hy sinh)",
        "realm": "Ẩn giấu thực lực Nguyên Anh Hậu Kỳ",
        "info": "Lão trưởng làng râu bạc mặc áo lục thêu cổ thụ ở Làng Hoa Thánh. Thực chất là Tinh Linh Thị Vệ cổ xưa tự phong ấn ở Hạ Giới suốt vạn năm để trông nom nhánh rễ Cây Hoa Thánh.",
        "journey": "Dẫn dắt Chiêu Quân từ những bước đầu tiên tại Làng Hoa Thánh, giao Dưỡng Kiếm Quyết và Thiên Cơ Dẫn Lộ Phù.",
        "ending": "Hy sinh tại Ch.388 khi đại trận Luyện Linh Tụ Ma phản phệ xuống Hạ Giới: gỡ bỏ phong ấn hòa tan toàn bộ sinh mệnh vào gốc Cây Hoa Thánh dựng màn chắn cứu trọn dân làng, kịp trao lại Hạt Giống Hoa Thánh cuối cùng cho Chiêu Quân mang lên Thượng Giới.",
        "chapters": [4, 7, 20, 71, 100, 249, 388, 1744, 1997],
    },
    {
        "id": "ta-truong-phong",
        "name": "Tạ Trường Phong",
        "aliases": ["Trường Phong", "Tạ huynh", "Tạ sư huynh"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Đệ tử thiên tài Thanh Phong Kiếm Phái · Tân Chưởng Môn (Hy sinh)",
        "realm": "Luyện Khí → Phản Hư",
        "info": "Kiếm tu mang Kiếm Thể tại Thanh Phong Kiếm Phái. Từ đối thủ trên võ đài trở thành huynh đệ sinh tử trung nghĩa nhất của Chiêu Quân.",
        "journey": "Cùng Chiêu Quân diệt Trương Hạc Niên, phá Tế Đàn Hắc Uyên, kế vị Chưởng Môn Thanh Phong Kiếm Phái sau tang lễ Lâm Thanh Huyền (Ch.249), tiến lên Thượng Giới gia nhập Tứ Đại Thánh Địa.",
        "ending": "Hy sinh bi tráng tại Ch.785 trên chiến trường Hư Không Tàn Giới: dùng thân Kiếm Thể chắn đòn đánh lén chí mạng của nội gián Lục Vô Nhai để cứu Chiêu Quân và Tiểu Mạch, truyền toàn bộ Kiếm Hồn vào Thanh Phong Kiếm giúp Chiêu Quân khai sáng Lôi Kiếm Đạo.",
        "chapters": [44, 46, 50, 91, 93, 100, 212, 245, 249, 551, 785, 1998],
    },
    {
        "id": "mo-dung-han",
        "name": "Mộ Dung Hàn",
        "aliases": ["Hàn Thiên Sư", "Organish", "Cựu Đại Tế Tửu"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Hàn Thiên Sư · Cựu Đại Tế Tửu Thánh Minh Thành (Hy sinh chuộc lỗi)",
        "realm": "Cựu Đại Thừa (Bậc 8) trọng thương đạo cơ — tự phong ấn ở Phản Hư Sơ Kỳ tại Thiên Lâm Thành",
        "info": "Kiến trúc sư đồng chế tác Tháp Vô Cực. Vì mang trọng thương đạo cơ từ đại kiếp năm xưa khiến thọ nguyên sắp cạn không thể phi thăng, ông tự phong ấn tu vi xuống Phản Hư Sơ Kỳ nương nhờ khe cổ trận chân Tháp Vô Cực tại Thiên Lâm Thành.",
        "journey": "Giải nguy cho Chiêu Quân trước sát ý của Dạ Lệ (Ch.98), âm thầm cảnh báo về lỗ hổng cổ tự trong tháp. Bàng hoàng khi phát hiện mình từng bị người bạn cũ Lạc Uyên lừa tráo cổ tự dưới đáy Tầng 15 (Ch.365–371), từ đó dốc sức chuộc lỗi cùng liên quân.",
        "ending": "Hy sinh tại Ch.1.680 trong chiến dịch Ngoại Giới: chủ động dùng toàn bộ nguyên thần làm trận nhãn băng phong vĩnh viễn khe nứt Hư Không Cổ Môn để đại quân Thập Tam Tộc tiến vào an toàn.",
        "chapters": [98, 107, 247, 282, 293, 365, 371, 489, 830, 1680, 1997],
    },
    {
        "id": "huyet-vo-da",
        "name": "Huyết Vô Dạ",
        "aliases": ["Thiếu chủ Huyết Vô Dạ", "Tu La Thiếu Chủ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thiếu chủ Tu La Huyết Sát Cổ Gia · Đại diện Ma Đạo Chính Thống (Hy sinh)",
        "realm": "Hóa Thần → Tiên Vương Tương Đương",
        "info": "Truyền nhân mang Thủy Tổ Huyết Mạch chân chính của Tu La Cổ Gia. Lạnh lùng, thực tế, tôn trọng kẻ mạnh và khinh bỉ bọn tà tu mạo danh Vô Ảnh Minh.",
        "journey": "Từng giao đấu thăm dò Chiêu Quân trong Huyết Lao Cổ Trận (Q7), sau liên minh cùng Chính Đạo và Thú Tộc bóc trần âm mưu vu oan của Vô Ảnh Minh, sát cánh qua Cửu Trùng Lôi Kiếp và chiến dịch Ngoại Giới.",
        "ending": "Hy sinh oanh liệt tại Ch.1.720 trước Hư Vô Cổ Môn: kích nổ toàn bộ Thủy Tổ Huyết Mạch tự bạo khóa chặt Hắc Nhật Ma Hoàng Dạ Vô Thương, mở đường cho Chiêu Quân giải cứu nguyên thần Hỗn Độn Cổ Tổ.",
        "chapters": [621, 690, 831, 1620, 1720, 1997],
    },
    {
        "id": "thach-cuu-trong",
        "name": "Thạch Cửu Trọng",
        "aliases": ["Nham Thần Vương", "Illecius", "Thạch tiền bối", "Nham Thân Phân Thân"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Nham Thần Vương · Thủ hộ Khu Mỏ Tinh Thạch & Tiền bối Thượng Giới",
        "realm": "Bản tôn Phản Hư (Bậc 6+) đã phi thăng Thượng Giới · Phân thân tại mỏ Hạ Giới: Kết Đan Đỉnh Phong (Bậc 3)",
        "info": "Cường giả mang Bất Diệt Kim Thân. Theo đúng Quy Tắc Thiên Đạo Hạ Giới, khi bản tôn đột phá Phản Hư đã phi thăng lên Thượng Giới, chỉ lưu lại một cỗ Nham Thân Phân Thân bậc Kết Đan Đỉnh Phong trấn giữ Khu Mỏ Tinh Thạch (Ch.11).",
        "journey": "Dìu dắt Chiêu Quân từ thuở Luyện Khí tại Khu Mỏ Tinh Thạch, cùng Hỏa Chấn Thiên chứng kiến dị tượng Cửu Vân Kim Đan (Ch.145). Khi Chiêu Quân lên Thượng Giới và Tân Tiên Giới, bản tôn Thạch Cửu Trọng hội ngộ và sát cánh giữ vững phòng tuyến hậu phương.",
        "ending": "Sống sót viên mãn tới kỷ nguyên Tân Tiên Giới, cùng Vệ Lăng Thiên canh giữ các cổng truyền tống an toàn và dự Lễ Hợp Tịch của Chiêu Quân – Tiểu Mạch ở Ch.1997.",
        "chapters": [11, 13, 20, 96, 100, 145, 249, 405, 1992, 1997, 2000],
    },
    {
        "id": "ve-lang-thien",
        "name": "Vệ Lăng Thiên",
        "aliases": ["Đại Chấp Chính", "Valerian", "Vệ Đại Chấp Chính"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Đại Chấp Chính Hội Đồng Thủ Hộ · Người gác Cổng Tháp Vô Cực",
        "realm": "Tự phong ấn ngưỡng Phản Hư Sơ Kỳ tại Thiên Lâm Thành · Thượng/Tiên Giới: Độ Kiếp → Chuẩn Tiên",
        "info": "Lão tổ mặc chiến giáp sắt đen lạnh lùng, thiết huyết vô tư. Để giữ phòng tuyến Cổng Tháp Vô Cực không bị Hạ Giới bài xích, ngài tự áp chế tu vi xuống ngưỡng Phản Hư Sơ Kỳ dựa vào đại trận cổ của tháp (Ch.96).",
        "journey": "Khảo tâm và trao Chìa Khóa Tháp Vô Cực cho Chiêu Quân (Ch.96–100), điều tra sổ sách nội gián Tần Gia – Hội Đồng, cố thủ giữ cửa tháp lúc biến cố Tầng 15 bùng nổ (Ch.371–397), sau dẫn quân tham chiến Ngoại Giới.",
        "ending": "Sống sót tới hồi kết viên mãn, cùng Thạch Cửu Trọng quản lý hệ thống truyền tống liên giới an toàn thay cho cổ tháp năm xưa (Ch.1997–2000).",
        "chapters": [96, 97, 100, 248, 293, 371, 397, 1744, 1992, 1997, 2000],
    },
    {
        "id": "hoa-chan-thien",
        "name": "Hỏa Chấn Thiên",
        "aliases": ["Liệt Viêm Tông Sư", "Ryxentia", "Hỏa tiền bối"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Đại Tông Sư Luyện Khí · Sư phụ rèn đúc của Chiêu Quân",
        "realm": "Hóa Thần (Bậc 5 ẩn thế Hạ Giới) → Chân Tiên tại Thượng/Tiên Giới",
        "info": "Một trong số ít bậc Hóa Thần ở ẩn tại Hạ Giới chờ cơ duyên phi thăng. Tính tình bộc trực, nóng như lửa lò rèn nhưng hết lòng bảo bọc nhân tài.",
        "journey": "Truyền thụ bí thuật tôi luyện và nâng cấp Thanh Phong Kiếm lên Huyền Phẩm rồi Bảo Khí (Ch.61, 146), tiến cử Chiêu Quân vào Thiên Lâm Thành, rèn Hộ Tâm Giáp gửi vào Tháp Vô Cực rồi chính thức phi thăng Thượng Giới ở Ch.288.",
        "ending": "Sống sót viên mãn, cùng đại đệ tử Trần Mặc giữ lửa cho các xưởng thần binh của Tân Tiên Giới và dự ngày vui Chiêu Quân – Tiểu Mạch.",
        "chapters": [61, 68, 72, 100, 146, 265, 288, 481, 1992, 1997, 2000],
    },
    {
        "id": "phong-vo-nhai",
        "name": "Phong Vô Nhai",
        "aliases": ["Thiên Lộ Chấp Sự", "Windylose", "Phong tiền bối"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thiên Lộ Chấp Sự Đại Sảnh Khởi Nguyên · Chủ Hôn Lễ Hợp Tịch",
        "realm": "Kết Đan Đỉnh Phong → Tiên Đạo Chấp Ấn",
        "info": "Trưởng bối áo bào trắng viền vàng cầm Thiên Cơ La Bàn. Chính ông là người kích hoạt sợi Thời Đạo mở khóa Thánh Linh Đạo Chủng trong người Chiêu Quân tại Ch.1.",
        "journey": "Hướng dẫn Chiêu Quân thuở nhập môn ở Đại Sảnh và Suối Nguồn Sinh Khí, âm thầm dõi theo suốt hành trình qua Thiên Cơ La Bàn, sau phụ trách đo đạc 3.600 đường linh mạch Tân Tiên Giới.",
        "ending": "Làm Chủ Hôn trong Lễ Hợp Tịch của Chiêu Quân và Tô Tiểu Mạch (Ch.1997) và tiễn hai người qua Quy Khư Chi Môn với chiếc la bàn báo bình an tuyệt đối (Ch.1999–2000).",
        "chapters": [1, 31, 100, 1992, 1997, 1999, 2000],
    },
    {
        "id": "lao-ngu-thanh-phong",
        "name": "Lão Ngư Thanh Phong",
        "aliases": ["Thiên Cơ Ngư Ông", "Ngư Lão", "Côn Đế"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thiên Cơ Ngư Ông (Côn Đế ẩn thế) · Phân thân câu cá Đầm Linh Ngư",
        "realm": "Tiên Vương / Côn Đế (lưu phân thân phàm nhân dạo chơi Hạ Giới)",
        "info": "Lão ông đội nón lá ngồi câu cá không mồi bên Đầm Linh Ngư ở Hạ Giới — hóa thân dạo chơi của một trong Ngũ Đại Thú Đế thượng cổ.",
        "journey": "Dạy Chiêu Quân chữ 'Tĩnh' (Ch.22), tặng Tĩnh Thủy Bối Khấu và ngầm vá khe nứt hư không bảo vệ Hạ Giới. Về sau dõi theo tới tận lúc mở Quy Khư Chi Môn.",
        "ending": "Trở về ngồi câu cá thanh thản bên Đầm Bích Thủy trong xanh của Tân Tiên Giới sau khi tiễn vợ chồng Chiêu Quân – Tiểu Mạch ra Đại Dương Chư Thiên.",
        "chapters": [21, 22, 24, 30, 100, 481, 1992, 1997, 1999, 2000],
    },
    {
        "id": "kim-van-luong",
        "name": "Kim Vạn Lượng",
        "aliases": ["Chưởng Quỹ Kim Vạn Lượng", "Kim chưởng quỹ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Chưởng Quỹ Vạn Bảo Lâu · Tổng quản thương lộ Tam Giới",
        "realm": "Kết Đan → Quản sự Thương Hội Liên Giới",
        "info": "Thương nhân phúc hậu mắt híp cười tươi như Di Lặc, gảy bàn tính ngọc tinh thông tin tức Tam Giới.",
        "journey": "Từ việc nhìn trúng tiềm năng Chiêu Quân ở Thanh Phong Trấn (Ch.42), hỗ trợ triệt phá Mạc Vô Tâm, cảnh báo Chợ Đen Vô Diện (Ch.73), đến việc che giấu tung tích và xây dựng mạng lưới tiếp vận Tam Giới.",
        "ending": "Đứng đầu tuyến Thương Lộ Tam Giới nối liền Hạ Giới – Thượng Giới – Tân Tiên Giới, góp sức tổ chức tiệc hỷ Làng Hoa Thánh (Ch.1997).",
        "chapters": [42, 53, 73, 100, 247, 1992, 1997, 2000],
    },
    {
        "id": "hien-vien-thanh-phong",
        "name": "Hiên Viên Thanh Phong",
        "aliases": ["Thanh Phong", "Hiên Viên huynh", "Nhân Hoàng Tiên Đế"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thiếu chủ Hiên Viên Nhân Hoàng Thế Gia · Tri kỷ sinh tử số một",
        "realm": "Trúc Cơ Tứ Hỏa → Nhân Hoàng Tiên Đế (Bậc 16)",
        "info": "Thiên kiêu mang Hoang Cổ Thánh Thể (bị Thiên Đạo đố kỵ nên đột phá tốn gấp đôi linh khí). Chính trực, hào sảng, trọng nghĩa.",
        "journey": "Từ chỗ nghi ngờ thân phận Hạ Giới đến kết nghĩa huynh đệ cùng Chiêu Quân đánh Hắc Uyên (Ch.91–93), vạch mặt Bạch Huyền Không ở Thượng Giới (Ch.481), giữ hậu phương Thanh Phong Kiếm Phái và huyết chiến Ngoại Giới.",
        "ending": "Chứng đạo Nhân Hoàng Tiên Đế, tiếp nhận Nhân Hoàng Ấn Ký trong Công Ước Thánh Linh để bảo hộ bình đẳng cho cả tu sĩ Phàm Thể tại Tân Tiên Giới.",
        "chapters": [84, 91, 93, 100, 481, 821, 1744, 1991, 1997, 2000],
    },
    {
        "id": "ly-ba-thien",
        "name": "Lý Bá Thiên",
        "aliases": ["Thiếu chủ Lý Gia", "Lý huynh"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thiếu Tông Chủ Thương Khung Lôi Đình Lý Gia · Đại tướng Trấn Biên",
        "realm": "Trúc Cơ Tứ Hỏa → Tiên Vương Đỉnh Phong",
        "info": "Thiên tài mang Hoang Cổ Bá Thể, thuở đầu kiêu ngạo khinh thường tu sĩ Hạ Giới ở Luận Đạo Đài (Ch.83–85), nhưng một khi bị thuyết phục bằng thực lực liền trở thành chiến hữu trung thành nhất.",
        "journey": "Từ đối thủ tỷ thí trở thành bạn đồng hành tin cậy qua Đại Hội Liên Tông (Ch.554), chiến dịch Sa Mạc Cổ Môn Ngoại Giới và trận giữ tháp trụ tinh lộ.",
        "ending": "Nhận binh phù Trấn Biên của Tân Tiên Giới, dẫn quân thiết huyết canh giữ Biên Ải Tinh Lộ suốt muôn đời thái bình.",
        "chapters": [83, 85, 554, 1745, 1991, 1997, 2000],
    },
    {
        "id": "bach-vu-hi",
        "name": "Bạch Vũ Hi",
        "aliases": ["Thánh Nữ Bạch Ngọc Gia", "Vũ Hi cô nương", "Bạch tỷ tỷ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thánh Nữ / Gia Chủ Bạch Ngọc Thiên Nhân Thế Gia",
        "realm": "Kết Đan → Tiên Đế Cảnh",
        "info": "Nữ kiếm tu thanh cao, lý trí, mang Thiên Linh Thể và Thời Đạo. Từng giữ nét rung động thầm lặng khi được Chiêu Quân cứu khỏi âm mưu Bạch Gia nhưng chọn giữ trọn tình tri kỷ trong sáng.",
        "journey": "Đồng hành cùng Chiêu Quân điều tra trận đồ sai lệch trong Tháp Vô Cực (Q3–Q4), thu thập bằng chứng lật mặt chú họ Bạch Huyền Không (Ch.481, Q8), rồi tham chiến Ngoại Giới.",
        "ending": "Thanh trừng nội phản tiếp quản Gia Chủ Bạch Ngọc Thế Gia, đưa gia tộc về chính đạo và làm bạn thân thiết suốt đời của vợ chồng Chiêu Quân – Tiểu Mạch.",
        "chapters": [144, 222, 250, 481, 831, 1745, 1991, 1997, 2000],
    },
    {
        "id": "luc-uan-nguyet",
        "name": "Lục Uẩn Nguyệt",
        "aliases": ["Công Chúa Tinh Linh", "Uẩn Nguyệt cô nương", "Lục tỷ tỷ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Công Chúa Nguyệt Ảnh Tinh Linh Vương Đình",
        "realm": "Nguyên Anh → Tiên Vương Cảnh",
        "info": "Nữ tu Tinh Linh Tộc trang nhã mang Thái Âm Thể, nắm giữ Tinh Linh Cổ Tinh Đồ và cung tiễn Hư Không Đạo.",
        "journey": "Ban đầu mang hàn độc Thái Âm Thể, dần hòa giải mối thù thượng cổ giữa Tinh Linh Tộc và Kim Ô Tộc nhờ kề vai chiến đấu cùng Hỏa Vô Kỵ qua Độc Lâm, Vạn Lôi Đài và Cấm Môn Thứ Bảy.",
        "ending": "Cùng Hỏa Vô Kỵ kiến thiết Tinh Linh Vương Đình và Nam Minh Hỏa Triều sống hòa bình bền vững, nên duyên lành sau đại chiến.",
        "chapters": [551, 567, 821, 831, 1745, 1991, 1997, 2000],
    },
    {
        "id": "hoa-vo-ky",
        "name": "Hỏa Vô Kỵ",
        "aliases": ["Thánh Tử Kim Ô", "Vô Kỵ huynh"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thánh Tử Phù Tang Kim Ô Triều",
        "realm": "Nguyên Anh → Tiên Vương Cảnh",
        "info": "Truyền nhân Thái Dương Thể nóng nảy, bộc trực nhưng rất trọng nghĩa. Có mối duyên cộng sinh âm dương sâu sắc với Lục Uẩn Nguyệt.",
        "journey": "Sát cánh cùng Chiêu Quân từ Địa Hỏa Luyện Ngục, Đại Hội Liên Tông, bảo vệ Vạn Lôi Đài (Ch.821) tới chiến dịch phá Dung Nham Cổ Môn Ngoại Giới.",
        "ending": "Thuyết phục các trưởng lão bảo thủ Kim Ô Tộc ký hòa ước với Tinh Linh Vương Đình, sánh bước cùng Lục Uẩn Nguyệt bảo hộ Tam Giới.",
        "chapters": [481, 521, 535, 821, 1745, 1991, 1997, 2000],
    },
    {
        "id": "hoa-linh-nhi",
        "name": "Hỏa Linh Nhi",
        "aliases": ["Chu Tước Sứ", "Linh Nhi"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Các Chủ Phân Điện Thông Linh Các · Cửu Thiên Chu Tước Sứ",
        "realm": "Hóa Thần → Tiên Vương Cảnh",
        "info": "Thiếu nữ Phượng Tộc hóa hình mặc váy lụa đỏ thẫm, hoạt bát tinh nghịch nhưng rất biết giữ lễ trước tình cảm của Chiêu Quân và Tiểu Mạch.",
        "journey": "Giới thiệu Tam Đại Khiếu Huyệt và Ngũ Đại Thần Thú cho Chiêu Quân ở Ch.74, hỗ trợ thu phục Dị Hỏa và thức tỉnh huyết mạch Bất Tử Thần Phượng tại Nam Minh Ly Hỏa Trận.",
        "ending": "Tu thành Cửu Thiên Chu Tước Sứ, trở thành cầu nối hòa giải vĩnh viễn giữa Nhân Tộc và Thú Tộc.",
        "chapters": [74, 521, 575, 1745, 1991, 1997, 2000],
    },
    {
        "id": "bach-duoc-tran",
        "name": "Bạch Dược Trần",
        "aliases": ["Cốc Chủ Bạch Dược Trần", "Sư phụ Tiểu Mạch"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Cốc Chủ Bách Thảo Cốc · Y Sư Hạ Giới",
        "realm": "Kết Đan",
        "info": "Vị y sư nhân hậu, thầy dạy đan dược đầu tiên của Tô Tiểu Mạch. Chính ông chữa độc vai cho Chiêu Quân và tặng viên Khai Khiếu Đan nâng Ngộ Tính lên 74 (Ch.39).",
        "journey": "Chăm lo hậu phương trị thương ở Bách Thảo Cốc, đào tạo Tô Tiểu Mạch bước lên con đường Đan Đạo chân chính.",
        "ending": "Chứng kiến đệ tử cưng Tô Tiểu Mạch thành thân cùng Vạn Cổ Đế Tôn Vương Chiêu Quân dưới gốc Hoa Thánh (Ch.1997) và tiếp tục truyền y thuật cứu người.",
        "chapters": [33, 39, 72, 101, 256, 1996, 1997, 1999],
    },
    {
        "id": "tran-mac",
        "name": "Trần Mặc",
        "aliases": ["Sư đệ Trần Mặc"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Đệ tử chân truyền của Liệt Viêm Tông Sư Hỏa Chấn Thiên",
        "realm": "Luyện Khí → Chân Tiên Luyện Khí Sư",
        "info": "Đệ tử chất phác, siêng năng tại Xưởng Rèn Hỏa Lò, kính trọng Chiêu Quân như huynh trưởng.",
        "journey": "Phụ thầy rèn Bảo Khí và Hộ Tâm Giáp gửi vào Tháp Vô Cực (Ch.265), tiếp quản lò rèn khi Hỏa Chấn Thiên phi thăng (Ch.288), sau hội ngộ lại ở Tân Tiên Giới.",
        "ending": "Cùng sư phụ giữ lửa tại các xưởng rèn liên giới, hỗ trợ xây dựng trụ thạch khóa tuyến thương lộ.",
        "chapters": [61, 145, 146, 265, 288, 1992, 1997, 2000],
    },
    {
        "id": "ba-tu-thao",
        "name": "Bà Tư Thảo",
        "aliases": ["Bà lão Tư Thảo", "Tư Thảo"],
        "tier": "phu",
        "category": "nhan-vat",
        "role": "Bà lão hái thuốc hiền hậu ở Làng Hoa Thánh",
        "realm": "Phàm Nhân",
        "info": "Người dân lương thiện sống tại Làng Hoa Thánh, từng được Chiêu Quân đứng ra bảo vệ sạp thuốc trước đám côn đồ Hắc Thủy Bang ở Ch.7.",
        "journey": "Gắn bó với Làng Hoa Thánh, dự tang lễ A Mộc (Ch.95) và được màn chắn sinh mệnh của Âu Dương Lẫm bảo vệ an toàn trong biến cố cuối Quyển 4 (Ch.388).",
        "ending": "Sống trọn một đời phàm nhân bình yên tại Làng Hoa Thánh, được Chiêu Quân nhắc nhớ như ký ức quê nhà ngay cả trong Tâm Ma Ảo Cảnh (Ch.822).",
        "chapters": [3, 7, 95, 388, 822],
    },
    {
        "id": "cong-ton-kiet",
        "name": "Công Tôn Kiệt",
        "aliases": ["Công tử Công Tôn Kiệt"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Công tử tiểu thế gia bám gót Lý Gia tại Thiên Lâm Ngoại Thành",
        "realm": "Trúc Cơ Nhất Hỏa (đẩy bằng đan dược)",
        "info": "Kẻ hợm hĩnh khoác cẩm bào thêu hạc bạc, xuất hiện ở Cổng Thành Bạch Ngọc (Ch.72) khinh miệt áo vải thô của Chiêu Quân và lại chế giễu tại Thương Hội Phách Châu (Ch.73).",
        "journey": "Bị kiếm khí Chân Hỏa của Chiêu Quân cảnh cáo ngay cổng thành, sau đó trơ mắt nhìn Chiêu Quân tự tế luyện thành công Thanh Phong Kiếm lên Linh Khí giữa đại sảnh nên cay cú báo tin cho Chợ Đen Vô Diện.",
        "ending": "Mất hết mặt mũi trước quần hùng tại Thiên Lâm Ngoại Thành; âm mưu mượn tay Chợ Đen Vô Diện cũng thất bại khi Chiêu Quân phá trận thoát thân an toàn.",
        "chapters": [72, 73, 77],
    },
    {
        "id": "chu-cuu",
        "name": "Chu Cửu",
        "aliases": ["Cai mỏ Chu Cửu"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Cai mỏ cấu kết Hắc Thủy Bang tại Khu Mỏ Tinh Thạch",
        "realm": "Luyện Khí sơ kỳ",
        "info": "Tên cai mỏ tham lam ức hiếp thợ mỏ nghèo và tuồn trộm quặng Nham Thạch Cổ nhiễm máu đen cho Mã Hắc Hổ.",
        "journey": "Phục kích Chiêu Quân trong đường hầm mỏ (Ch.14) hòng diệt khẩu nhưng bị đánh bại và bắt sống khai ra đường dây quặng máu.",
        "ending": "Bị Chiêu Quân giao nộp cho Nham Thần Vương Thạch Cửu Trọng thẩm vấn và trừng trị theo luật khu mỏ (Ch.15).",
        "chapters": [5, 12, 14, 15],
    },
    {
        "id": "ma-hac-ho",
        "name": "Mã Hắc Hổ",
        "aliases": ["Bang chủ Hắc Thủy Bang"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Bang chủ Hắc Thủy Bang ngoài Rừng Hắc Mộc",
        "realm": "Luyện Khí Tầng 6",
        "info": "Thủ lĩnh toán cướp mỏ và buôn lậu đan độc ngoài Rừng Hắc Mộc, cấu kết với Mạc Vô Tâm.",
        "journey": "Bắt cóc dân làng vào Rừng Hắc Mộc khuân quặng máu; giao chiến 20 hiệp cùng Chiêu Quân bên đống lửa trại (Ch.18).",
        "ending": "Bị Chiêu Quân đâm trúng huyệt vai hạ gục tại trại Hắc Thủy Bang, thu giữ mảnh da dê mật báo 'Đàm Ngư — Đêm Trăng' (Ch.18–19).",
        "chapters": [14, 17, 18, 19],
    },
    {
        "id": "doc-ba-nuong",
        "name": "Độc Bà Nương",
        "aliases": ["Lão yêu bà Thủy Động"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Yêu tu luyện vạc độc dưới đáy Đầm Linh Ngư",
        "realm": "Luyện Khí Tầng 8",
        "info": "Ả tà tu chuyên luyện độc thủy từ xác thủy quái, bơm ngược theo mạch ngầm nhằm đầu độc rễ Cây Hoa Thánh.",
        "journey": "Làm Chiêu Quân trúng độc vai trái lúc giải cứu ngư dân (Ch.26), sau bị Chiêu Quân dùng hỏa công phá vòng ngoài thủy động.",
        "ending": "Bị Chiêu Quân chém gãy trượng rắn và kết liễu ngay trong thủy động ngầm ở Ch.29, vạc độc bị đập tan.",
        "chapters": [23, 25, 26, 28, 29],
    },
    {
        "id": "mac-vo-tam",
        "name": "Mạc Vô Tâm",
        "aliases": ["Huyết Độc Tán Nhân", "Mạc đạo nhân"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Tán tu tà đạo buôn Tụ Khí Đan chứa Ma Ấn",
        "realm": "Luyện Khí Tầng 10",
        "info": "Gã đạo sĩ mặt sẹo đứng sau đường dây trộn Huyết Sát Thảo và Ma Ấn vào đan dược giá rẻ đầu độc tu sĩ Hạ Giới.",
        "journey": "Thoát chạy khỏi miếu hoang nhờ bùa độn thổ (Ch.37), sau liều lĩnh bắt cóc Tô Tiểu Mạch tại chợ đêm Thanh Phong Trấn (Ch.53).",
        "ending": "Bị Chiêu Quân phối hợp Kim Vạn Lượng chặn đường đánh phế đan điền tại ngõ hẻm Thanh Phong Trấn ở Ch.53, để lộ mật thư của Trương Hạc Niên.",
        "chapters": [17, 19, 36, 37, 52, 53],
    },
    {
        "id": "truong-hac-nien",
        "name": "Trương Hạc Niên",
        "aliases": ["Nhị Trưởng Lão Trương Hạc Niên"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Phản đồ Nhị Trưởng Lão Thanh Phong Kiếm Phái",
        "realm": "Luyện Khí Tầng 15 Đỉnh Phong",
        "info": "Kẻ bề ngoài nghiêm khắc trong Thanh Phong Kiếm Phái nhưng ngầm cấu kết Huyết Sát Đường dựng Tiểu Huyết Trận tế sống dân trấn để đổi cơ hội Trúc Cơ.",
        "journey": "Hãm hại Chiêu Quân và Tạ Trường Phong ở Rừng Sương Mù, đầu độc trà của Lâm Thanh Huyền và vu khống trước đại điện (Ch.47–55).",
        "ending": "Bị Chiêu Quân bất ngờ thức tỉnh Linh Thể ngay giữa lằn ranh sinh tử và tung kiếm chém chết tại bậc thềm Tàng Kinh Các ở Ch.59.",
        "chapters": [44, 47, 49, 53, 55, 57, 59],
    },
    {
        "id": "tong-le",
        "name": "Tống Lệ",
        "aliases": ["Huyết Lang Sứ", "Huyết Lang Sứ Tống Lệ"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Sứ giả chấp pháp Huyết Sát Đường",
        "realm": "Trúc Cơ Nhị Hỏa",
        "info": "Tên ma tu đeo mặt nạ sói nhe nanh đỏ thẫm, từng bại dưới tay Lâm Thanh Huyền rồi bị Chiêu Quân chém vỡ mặt nạ rạch mặt tại Hắc Phong Hạp (Ch.71).",
        "journey": "Cố thủ Huyết Sát Trận Mù ở tầng trung gian Địa Mạch Hắc Uyên hòng báo thù Chiêu Quân.",
        "ending": "Bị Truy Hồn Phi Kiếm hợp nhất Kiếm Văn của Chiêu Quân đâm xuyên ngực kết liễu tại Ch.91.",
        "chapters": [56, 58, 71, 91],
    },
    {
        "id": "le-vo-thanh",
        "name": "Lệ Vô Thanh",
        "aliases": ["Tổng Đường Chủ Lệ Vô Thanh"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Tổng Đường Chủ Huyết Sát Đường Hạ Giới · Trùm cuối Quyển 1",
        "realm": "Trúc Cơ Tứ Hỏa Đỉnh Phong (Huyết tế chạm Bán Bộ Kim Đan)",
        "info": "Ma đầu tay cầm Huyết Sát Ma Đao Địa Phẩm, dựng Chuông Máu dưới đáy Địa Mạch Hắc Uyên rút cạn long mạch Hạ Giới cống nạp lên Vô Ảnh Minh.",
        "journey": "Lấy dân Làng Hoa Thánh làm con tin ép Chiêu Quân tự phế, huyết tế bốn Huyết Vệ đánh trọng thương Hiên Viên Thanh Phong và đâm xuyên ngực A Mộc.",
        "ending": "Bị Chiêu Quân đốn ngộ Kiếm Tâm Thông Minh kết hợp Kiếm Văn chém gục và trảm sát tại Ch.94.",
        "chapters": [71, 91, 92, 93, 94],
    },
    {
        "id": "vo-dien-khach",
        "name": "Vô Diện Khách",
        "aliases": ["Chủ sạp Chợ Đen Vô Diện"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Nhân vật bí ẩn Chợ Đen Vô Diện tại Thiên Lâm Ngoại Thành",
        "realm": "Trúc Cơ Nhị Hỏa",
        "info": "Chủ sạp đeo mặt nạ trắng không ngũ quan, cố ý tung mảnh Cổ Tự Kiếm Văn gỉ sét làm mồi nhử để dò xét tu sĩ có Đạo Chủng hoặc thần hồn đặc biệt (Ch.77–78).",
        "journey": "Bị Chiêu Quân phá trận thoát thân an toàn sau khi thu hồi mảnh Kiếm Văn.",
        "ending": "Đường dây Chợ Đen Vô Diện bị Hội Đồng Thủ Hộ và Kim Vạn Lượng triệt phá dần khi mạng lưới Vô Ảnh Minh sụp đổ ở Hạ Giới.",
        "chapters": [73, 77, 78],
    },
    {
        "id": "da-le",
        "name": "Dạ Lệ",
        "aliases": ["Cửu U Ảnh Sứ", "Cửu U Ảnh Sứ Dạ Lệ"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Cửu U Ảnh Sứ của Vô Ảnh Minh · Trùm đối đầu Quyển 2–4",
        "realm": "Nguyên Anh Hậu Kỳ → Đỉnh Phong (đốt thọ nguyên)",
        "info": "Sứ giả ma đạo đôi mắt tím lạnh như băng, từng bị Mộ Dung Hàn phất tay áo đánh lui từ đỉnh Tháp Vô Cực ở Ch.98.",
        "journey": "Thiết kế Huyết Nguyệt Đại Trận ám sát Chiêu Quân lúc Kết Anh khiến Lâm Thanh Huyền hy sinh (Ch.245), sau bị Chiêu Quân chém trọng thương (Ch.248), tiếp tục đốt thọ nguyên cố thủ Tầng 13–15.",
        "ending": "Bị Chiêu Quân dùng Thất Văn Hợp Nhất và Kiếm Tâm Thông Minh chém đầu diệt tận gốc ở phần mở đầu Quyển 4 (Ch.308–310), trả trọn thù cho Lâm Thanh Huyền và A Mộc.",
        "chapters": [98, 107, 143, 213, 242, 245, 248, 266, 284, 308],
    },
    {
        "id": "tan-hao",
        "name": "Tần Hạo",
        "aliases": ["Công tử Tần Hạo"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Đích tôn chi thứ kiêu ngạo của Thành Đô Tần Gia tại Tháp Vô Cực",
        "realm": "Trúc Cơ Tứ Hỏa",
        "info": "Công tử Tần Gia chặn cửa tiền sảnh tầng một Tháp Vô Cực (Ch.102) đòi thu phí bảo kê tu sĩ áo vải.",
        "journey": "Xua thuộc hạ tấn công Chiêu Quân nhưng bị kiếm ý dọa khiếp vía.",
        "ending": "Thất bại nhục nhã ngay cửa tháp, kéo theo anh họ Tần Phong và cả chi nhánh Tần Gia vào thế đối đầu dẫn tới ngày sụp đổ.",
        "chapters": [102, 103],
    },
    {
        "id": "tan-phong",
        "name": "Tần Phong",
        "aliases": ["Thiếu chủ Tần Phong"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Thiếu chủ Thành Đô Tần Gia",
        "realm": "Trúc Cơ Đỉnh Phong → Kết Đan",
        "info": "Kẻ ôm mộng mượn tay Vô Ảnh Minh đánh bại Chiêu Quân để bước lên Nguyên Anh, nhưng liên tiếp bị Chiêu Quân nghiền nát tự tin.",
        "journey": "Âm mưu phục kích tại Tháp Vô Cực và câu kết Dạ Lệ ở Thanh Phong Sơn.",
        "ending": "Sụp đổ hoàn toàn khi sổ sách buôn lậu Huyết Tinh Phù của Tần Gia bị Chiêu Quân và Vệ Lăng Thiên phanh phui (Q3–Q4).",
        "chapters": [107, 144, 235, 247, 249],
    },
    {
        "id": "hu-khong-ma-vuong",
        "name": "Hư Không Ma Vương",
        "aliases": ["Ác Thi Tầng 15"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Ác Thi của Lạc Uyên bị giam tại Tầng 15 Tháp Vô Cực",
        "realm": "Đỉnh cao phong ấn Tháp Vô Cực",
        "info": "Ác niệm do Lạc Uyên tự chặt bỏ từ Kỷ Nguyên IV, cố tình để liên quân giam dưới đáy Tháp Vô Cực làm lõi hút mạch nuôi Luyện Linh Tụ Ma Đại Trận.",
        "journey": "Đối đầu ba hiệp kinh thiên động địa cùng Chiêu Quân, Thanh Long Tiểu Thanh và Bạch Vũ Hi ở Q4.",
        "ending": "Bị Chiêu Quân chém vỡ hạch tâm ở Phần 36 (đoạt danh hiệu Vua Hầm Ngục), nhưng cái chết của nó vô tình kích hoạt van Luyện Linh Tụ Ma Đại Trận (Cú Lật Ngược Thứ Nhất).",
        "chapters": [269, 299, 321, 351, 361],
    },
    {
        "id": "luc-vo-nhai",
        "name": "Lục Vô Nhai",
        "aliases": ["Phó Tông Chủ Lục Vô Nhai"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Nội gián cấp cao của Vô Ảnh Minh trong Ngũ Hành Tông",
        "realm": "Hóa Thần Đỉnh Phong → Phản Hư",
        "info": "Phó Tông Chủ Ngũ Hành Tông ngoài mặt chính trực nhưng ngầm bắt tay Bạch Huyền Không tuồn Đan Độc Biến Dị khắp Thượng Giới.",
        "journey": "Dùng quyền lực gạt bỏ điều tra, cấu kết hãm hại đan sư trẻ và đánh lén Chiêu Quân ở Hư Không Tàn Giới khiến Tạ Trường Phong hy sinh (Ch.785).",
        "ending": "Bị Chiêu Quân dùng Thần Thức và chứng cứ đan dược của Tô Tiểu Mạch vạch mặt triệt để và đền tội (Q8).",
        "chapters": [481, 551, 581, 785],
    },
    {
        "id": "bach-huyen-khong",
        "name": "Bạch Huyền Không",
        "aliases": ["Đại Chấp Sự Bạch Huyền Không"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Phản đồ Bạch Ngọc Thiên Nhân Thế Gia · Nội gián Vô Ảnh Minh",
        "realm": "Phản Hư Hậu Kỳ",
        "info": "Chú họ của Bạch Vũ Hi, dùng Tẩy Tích Thời Đạo xóa dấu vết kho đan độc (Ch.481) và tráo Thời Không Đạo Văn trong Tháp Vô Cực.",
        "journey": "Kích động chia rẽ Hiên Viên Gia – Lý Gia – Tu La Cổ Gia; bị Bạch Vũ Hi và Chiêu Quân phanh phui chứng cứ trốn sang Ngoại Giới.",
        "ending": "Mất hết danh dự bị trục xuất khỏi Bạch Ngọc Thế Gia và bị thanh trừng triệt để trước chiến dịch Ngoại Giới.",
        "chapters": [371, 481, 610, 750],
    },
    {
        "id": "da-vo-thuong",
        "name": "Dạ Vô Thương",
        "aliases": ["Hắc Nhật Ma Hoàng"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Ma Hoàng trấn giữ Hư Không Cổ Môn (Ngoại Giới)",
        "realm": "Tiên Vương / Ma Vương (Bậc 15)",
        "info": "Cường giả Ma Đạo đọa lạc dưới trướng Lạc Uyên, canh giữ Hư Không Cổ Môn nơi giam cầm nguyên thần Hỗn Độn Cổ Tổ.",
        "journey": "Giao chiến khốc liệt với liên quân Thập Tam Tộc ở Quyển 15.",
        "ending": "Bị Huyết Vô Dạ tự bạo Thủy Tổ Huyết Mạch khóa chặt để Chiêu Quân tung đòn kết liễu tại Hư Không Cổ Môn (Ch.1720).",
        "chapters": [1710, 1720],
    },
    {
        "id": "lac-uyen",
        "name": "Lạc Uyên",
        "aliases": ["Hư Vô Kiếp Chủ", "Thực Tâm Thiên Đạo Thể", "Chủ nhân Vô Ảnh Minh"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Đại phản diện tối thượng · Hư Vô Kiếp Chủ",
        "realm": "Tiên Đế Đỉnh Phong → Thực Tâm Thiên Đạo Thể (Bậc 16)",
        "info": "Thiên tài tuyệt đại Kỷ Nguyên III mang song huyết mạch Hỗn Độn – Thánh Linh. Vì nhìn thấu Kỷ Nguyên Thanh Trừ nên chọn con đường tàn khốc 'Thực Tâm Thiên Đạo' — thu hoạch chúng sinh để biến thành bàn đạp phá mở Quy Khư Chi Môn.",
        "journey": "Dựng Vô Ảnh Minh, tráo cổ tự Tháp Vô Cực, mở Sáu Cổ Môn Ngoại Giới, và chờ đón Chiêu Quân bước vào Cấm Môn Thứ Bảy trong trận quyết chiến ba tầng huyền diệt (Vô Tướng Pháp Thân → Ma Đế Chân Thân → Thực Tâm Thiên Đạo Thể).",
        "ending": "Bị Vạn Cổ Đế Tôn Vương Chiêu Quân đánh bại hoàn toàn tại Hư Vô Tâm Uyên (Q18); di vật Nửa Chiếc Chìa Khóa Giới Ngoại rơi lại trong tay Chiêu Quân để mở ra chân tướng Quy Khư Chi Môn ở Ch.1992–2000.",
        "chapters": [98, 293, 365, 1744, 1920, 1965, 1992, 2000],
    },
    {
        "id": "hon-don-co-to",
        "name": "Hỗn Độn Cổ Tổ",
        "aliases": ["Cổ Tổ Hỗn Độn", "Sư huynh của Lạc Uyên"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Hỗn Độn Tộc · Sư huynh của Lạc Uyên",
        "realm": "Thủy Tổ (Bậc 16)",
        "info": "Bậc thủy tổ mang Khai Thiên Hỗn Độn Huyết, bị Lạc Uyên phản bội giam giữ nguyên thần sau Hư Không Cổ Môn.",
        "journey": "Được Chiêu Quân giải cứu nguyên thần ở Q15, gửi gắm Hỗn Độn Chi Khí giúp nâng Bản Mệnh Pháp Bảo lên Hỗn Độn Linh Bảo và dưỡng thương dưới tán Cây Hoa Thánh trong Tiểu Vũ Trụ (Ch.1744).",
        "ending": "Sau chiến thắng, nguyên thần Cổ Tổ hòa mình vào bầu trời Tân Tiên Giới để giữ ổn định quy luật hỗn độn vĩnh viễn (Ch.1991).",
        "chapters": [1725, 1744, 1745, 1991, 1997],
    },
    {
        "id": "thanh-lien-dao-chu",
        "name": "Thanh Liên Đạo Chủ",
        "aliases": ["Thánh Linh Thủy Tổ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Thánh Linh Tộc · Chủ nhân Thánh Linh Đạo Chủng",
        "realm": "Thủy Tổ (Bậc 16)",
        "info": "Vị Thủy Tổ Kỷ Nguyên IV đã dùng thân xác hóa ngọc ôm giữ Thánh Linh Đạo Thụ suốt vạn năm và tách ra hàng vạn Thánh Linh Đạo Chủng gửi xuống Hạ Giới.",
        "journey": "Truyền ký ức Kỷ Nguyên IV và chân tướng Thực Tâm Đan cho Chiêu Quân tại Phế Tích Thánh Linh Thần Điện (Q11).",
        "ending": "Ý chí được Chiêu Quân hồi sinh hòa vào Tâm Đạo Thụ trong kỷ nguyên Tam Giới tái sinh.",
        "chapters": [1080, 1140, 1980],
    },
    {
        "id": "duoc-tran-tu",
        "name": "Dược Trần Tử",
        "aliases": ["Cửu Phẩm Đan Đế"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Điện Chủ Thái Thượng Đan Đế Điện · Sư phụ của Tô Tiểu Mạch tại Tiên Giới",
        "realm": "Tiên Tôn (Bậc 14) · Cửu Phẩm Đan Đế",
        "info": "Bậc đan sư tối cao tại Tiên Giới, giữ Thái Ất Tử Kim Linh Đỉnh nguyên bản.",
        "journey": "Thu nhận Tô Tiểu Mạch làm truyền nhân chân chính ở Quyển 12, hỗ trợ luyện đan chống lại dịch Ma Ấn và Cấm Môn Thứ Bảy.",
        "ending": "Chứng kiến đệ tử Tô Tiểu Mạch bước lên đỉnh cao Đan Đế và thành thân viên mãn cùng Chiêu Quân.",
        "chapters": [785, 1220, 1991],
    },
    {
        "id": "diep-co-thanh",
        "name": "Diệp Cô Thành",
        "aliases": ["Vạn Cổ Kiếm Tôn", "Kiếm Chủ Diệp Cô Thành"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Kiếm Chủ Thượng Thanh Kiếm Tông tại Tiên Giới",
        "realm": "Tiên Vương (Bậc 15)",
        "info": "Kiếm tôn tọa trấn Thượng Thanh Kiếm Trủng, chỉ đối thoại bằng kiếm ý.",
        "journey": "Khảo nghiệm kiếm tâm Chiêu Quân khi mới đặt chân tới Tiên Giới (Q10), trao truyền thừa Bộ Tứ Tru Tiên Kiếm.",
        "ending": "Tiếp tục trấn giữ Thượng Thanh Kiếm Trủng trong kỷ nguyên mới của Tân Tiên Giới.",
        "chapters": [960, 1000],
    },
    {
        "id": "quy-tac-tam-gioi",
        "name": "Quy Tắc Phân Tầng Giới Vực & Tu Vi Tam Giới",
        "aliases": ["Quy tắc Thiên Lâm Thành", "Quy tắc Hạ Giới", "Quy tắc Thượng Giới", "Phân tầng tu vi", "Thạch Cửu Trọng phân thân"],
        "tier": "quy-tac",
        "category": "quy-tac",
        "role": "Hệ thống quy chuẩn Thiên Đạo giữa Hạ Giới – Thiên Lâm Thành – Thượng Giới – Tiên Giới",
        "realm": "Thiết lập chuẩn tại Chương 11 & Chương 72",
        "info": "Hạ Giới linh khí loãng: phổ biến Luyện Khí – Trúc Cơ; Kết Đan là tông sư/cốc chủ một phương (nên Thạch Cửu Trọng sau khi đạt Phản Hư phải phi thăng Thượng Giới, chỉ lưu lại Nham Thân Phân Thân Kết Đan Đỉnh Phong giữ mỏ); Nguyên Anh là lão tổ thành đô hiếm khi lộ mặt; Hóa Thần chỉ lác đác vài bậc ẩn thế chờ phi thăng.",
        "journey": "Thiên Lâm Thành vẫn chịu áp chế quy tắc Hạ Giới, không thể dung chứa uy năng Phản Hư toàn lực hay Đại Thừa/Độ Kiếp tùy tiện xuất hiện: người mang Hóa Thần Hậu Kỳ hoặc Phản Hư Sơ Kỳ tự phong ấn đều là tộc trưởng, lão tổ chờ Thông Đạo Thượng Giới mở ra, hoặc kẻ trọng thương đạo cơ / thọ nguyên sắp cạn không thể phi thăng (như Mộ Dung Hàn và Vệ Lăng Thiên).",
        "ending": "Trên Thượng Giới, cường giả Bậc 8 (Đại Thừa / Thánh Thú) và Bậc 9 (Chân Tiên / Chân Ma...) đã là Đại Trưởng Lão hoặc Tộc Trưởng một phương, tuyệt đối không xuất hiện tùy tiện nơi phàm tục.",
        "chapters": [11, 72, 96, 98],
    },
    {
        "id": "that-giai-phuc-trang",
        "name": "Thất Giai Phục Trang Vương Chiêu Quân",
        "aliases": ["Ngoại trang Vương Chiêu Quân", "Phục trang Vương Chiêu Quân", "Trang phục Vương Chiêu Quân"],
        "tier": "quy-tac",
        "category": "quy-tac",
        "role": "Lộ trình thay đổi ngoại trang theo từng cảnh giới đạo cốt của Vương Chiêu Quân",
        "realm": "Ch. 1 → Ch. 2.000",
        "info": "Vương Chiêu Quân không mặc mãi một bộ áo vải thô từ đầu tới cuối, mà thay đổi 7 bộ phục trang xứng tầm tiên nhân đạo cốt qua các mốc đột phá lớn.",
        "journey": "(1) Ch.1–144: Thanh Sam Vải Thô · (2) Ch.145 Kết Đan: Thanh Vân Huyền Bào · (3) Ch.248 Nguyên Anh: Bạch Ngọc Thanh Vân Tiên Bào + Thanh Ngọc Liên Quan (bảnh bao, uy nghi tiên phong đạo cốt) · (4) Ch.488 Hóa Thần: Tử Lôi Huyền Thanh Trường Bào · (5) Ch.831 Độ Kiếp: Cửu Tiêu Kim Lôi Tiên Y · (6) Ch.900 Tiên Giới: Thượng Thanh Tinh Hà Tiên Bào · (7) Ch.1743–2000 Tiên Vương & Đế Tôn: Thánh Linh Hỗn Nguyên Đế Bào.",
        "ending": "Tới Chương 2000 bước qua Quy Khư Chi Môn, Vương Chiêu Quân khoác bộ Thánh Linh Hỗn Nguyên Đế Bào thanh thoát song hành cùng Tô Tiểu Mạch, giữ chiếc túi thơm / dải lụa đỏ đồng tâm bên chuôi Thanh Phong Kiếm.",
        "chapters": [1, 145, 248, 488, 831, 900, 1743, 1997, 2000],
    },
]

CURATED_HOANG_TO = [
    {
        "id": "khong-minh",
        "name": "Không Minh",
        "aliases": ["Hoang Tổ", "Minh ca", "Hoang Tôn", "Hoang Tổ Không Minh"],
        "tier": "chinh",
        "category": "nhan-vat",
        "role": "Nhân vật chính · Thiên Kiêu Chi Tử, Thiên Tài Triệu Năm Có Một · Thủy Tổ Hoang Đạo",
        "realm": "Phàm Thân → Hoang Vương (Q4) → Hoang Tôn (Q5) → Hoang Tổ (Bậc 12 Thái Sơ Hoang Giới)",
        "appearance": "Sở hữu ngoại hình đẹp nhất trong cả 3 bộ truyện (Truyền Kỳ Thánh Linh, Hoang Tổ, Tổ Long): mày kiếm sắc nét như họa, mắt sâu tinh hà, da bạch ngọc, tóc đen dài bay tự do. Suốt từ thuở đạp thiên đến thời kỳ đỉnh cao hàng vạn năm sau luôn giữ vẻ ngoài thanh niên tuấn tú chưa ngoài 20 tuổi.",
        "info": "Sinh ra mang Vô Huyết Phàm Thân tại biên cảnh Thái Sơ Hoang Giới — chốn hỗn độn không bao giờ có bình yên, hắc ám nổi loạn khắp giới. Không Minh đi trọn Hoang Đạo Thập Nhị Cảnh (12 cảnh giới 2 chữ: Phàm Thân → Dẫn Hoang → Ngưng Văn → Khai Mạch → Tạo Pháp → Hoang Vương → Hoang Tôn → Trảm Cổ → Phá Giới → Kiếp Thánh → Thánh Tổ → Hoang Tổ).",
        "journey": "Từ Ch.1 ở Tàng Đá Hoang Khư rèn Phàm Thân, mở 9 khiếu Dẫn Hoang, khắc Hoang Văn Ngưng Văn, vẽ 12 kinh mạch nhân tạo Khai Mạch (sau khi đại huynh Thiết Sơn hy sinh Ch.275), dựng Tháp Truyền Đạo định chuẩn Tạo Pháp, bước lên Hoang Vương rồi đột phá Hoang Tôn (Ch.426), sau khi lão sư Mặc Thương hóa đá trấn Bắc Minh Uyên (Ch.484) đã khắc bia Hoang Tổ (Ch.494). Hậu kỳ vượt Trảm Cổ, Phá Giới, Kiếp Thánh, Thánh Tổ để đạt tới Hoang Tổ.",
        "ending": "Đạt tới Bậc 12 Hoang Tổ, hoàn thiện Tam Thập Lục Bộ Hoang Phẩm và phong ấn Hắc Ám Thực Giới ở Quyển 15; tấm Trấn Giới Đạo Bia mang hai chữ 'Hoang Tổ' cùng 36 bộ Hoang Phẩm rơi qua khe nứt vị diện xuống Thánh Linh Tiên Vực (TTTL Ch.204). Song hành cùng Thẩm Thanh Y trấn thủ biên giới thái cổ thiên thu.",
        "chapters": [1, 32, 68, 100, 200, 275, 300, 400, 484, 491, 500],
    },
    {
        "id": "tham-thanh-y",
        "name": "Thẩm Thanh Y",
        "aliases": ["Thanh Y", "Nữ y Thanh Y"],
        "tier": "chinh",
        "category": "nhan-vat",
        "role": "Đạo lữ duy nhất (không hậu cung) · Truyền nhân Dược Mạch Hoang Cổ",
        "realm": "Dược Mạch Sơ Khởi → Dược Mạch Chí Tôn",
        "appearance": "Thiếu nữ mặc váy áo xanh nhạt thanh nhã, đeo gùi trúc và hồ lô ngọc xanh biếc, ánh mắt ôn nhu mà kiên định.",
        "info": "Truyền nhân cuối cùng của Dược Mạch Hoang Cổ từng bị Huyết Mạch Thần Điện săn đuổi luyện trường sinh dược. Sớm nhận ra giá trị phi phàm của Vô Huyết Phàm Thân nơi Không Minh.",
        "journey": "Gặp Không Minh tại Thung Lũng Khói Xám (Q1), đồng hành qua Cổ Hoang Thành, Hẻm Núi Độc Chướng, Bách Dược Cốc và Bắc Minh Uyên (Ch.491–500). Về sau hợp bích Dược Đạo cùng Hoang Đạo giúp Không Minh vượt chín lần tan rã tái sinh.",
        "ending": "Thức tỉnh Dược Mạch Chí Tôn cứu chữa liên quân vạn tộc trong Đại Kiếp Thực Giới, mãi mãi đồng hành cùng Không Minh trấn thủ Thái Sơ Hoang Giới.",
        "chapters": [23, 27, 100, 275, 491, 500],
    },
    {
        "id": "thiet-son",
        "name": "Thiết Sơn",
        "aliases": ["Đại huynh Thiết Sơn"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Đại huynh kết nghĩa đầu tiên của Không Minh (Hy sinh)",
        "realm": "Luyện Thể Vô Huyết",
        "info": "Tiều phu kiêm thợ săn khỏe mạnh, bộc trực nơi biên cảnh, là người đầu tiên coi Không Minh như đệ đệ ruột thịt giữa thời đại sùng bái huyết mạch.",
        "journey": "Cùng Không Minh rời biên cảnh tiến vào Hoang Cổ Tàn Vực và Hẻm Núi Độc Chướng.",
        "ending": "Hy sinh bi tráng tại Quyển 3 (Ch.275): đốt cháy toàn bộ sinh cơ dùng thân xác chắn cửa hẻm núi giữ chân Chấp Pháp Sứ Huyết Mạch Thần Điện cho Không Minh và Thẩm Thanh Y thoát thân, trở thành ý chí giúp Không Minh khắc nét Hoang Văn đầu tiên lên cột sống.",
        "chapters": [35, 105, 275, 491, 500],
    },
    {
        "id": "mac-thuong",
        "name": "Mặc Thương",
        "aliases": ["Lão sư Mặc Thương", "Lão thợ rèn Mặc Thương"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Lão sư khai tâm · Cựu tông sư giải phẫu & trận pháp cổ (Hy sinh)",
        "realm": "Cựu đại năng bị phế huyết mạch → Hòa thân giữ khe nứt Bắc Minh Uyên",
        "info": "Lão thợ rèn cụt một tay ẩn cư tại Lò Rèn Tàn Hoang, từng bị Huyết Mạch Thần Điện phế bỏ huyết mạch.",
        "journey": "Dạy Không Minh dùng búa sắt rèn Phàm Thân (Ch.13–18), sau truyền toàn bộ kiến thức giải phẫu hoang thú giúp chàng vẽ nên 12 kinh mạch nhân tạo và sáng tạo công pháp Hoàng–Huyền Phẩm.",
        "ending": "Hy sinh oanh liệt tại Quyển 5 (Ch.484): tự bạo tàn khu hòa cùng Thiên Tượng Trấn Giới Ấn hóa thành tượng đá khóa chặt khe nứt Bắc Minh Uyên, trao lại thẻ ngọc Bản Đồ Khe Nứt Tam Thiên Hạ Vị Diện và đường tới Cổ Tàng Đạo Viện.",
        "chapters": [13, 15, 100, 310, 400, 484, 491, 500],
    },
    {
        "id": "lan-khoi",
        "name": "Lân Khôi",
        "aliases": ["Cháu đích tôn Thế Gia Huyết Lân"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Thiếu niên kiêu ngạo dòng chính Thế Gia Huyết Lân",
        "realm": "Huyết mạch Xích Lân trung đẳng",
        "info": "Kẻ thử huyết thành công tại Tế Đàn Huyết Thạch ở Ch.1, liền sỉ nhục Không Minh ở Ch.1–2 và giẫm nát phần bánh cám khô của chàng.",
        "journey": "Làm bàn đạp kiêu căng cho hệ thống phân biệt huyết mạch nơi biên cảnh Tàng Đá Hoang Khư.",
        "ending": "Bị tốc độ quật khởi kinh người của Không Minh bỏ xa hàng vạn dặm khi Thế Gia Huyết Lân sụp đổ trước bước chân Hoang Đạo.",
        "chapters": [1, 2, 10],
    },
    {
        "id": "lan-bao",
        "name": "Lân Báo",
        "aliases": ["Chấp sự Lân Báo"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Chấp sự Tế Đàn Huyết Thạch Thế Gia Huyết Lân",
        "realm": "Huyết mạch sơ cấp",
        "info": "Tên chấp sự mặt lạnh tước bỏ phần ăn linh nhục của Không Minh ở Ch.2.",
        "journey": "Chuyên chèn ép các lao dịch Vô Huyết tại Phế Khu Đá Đen.",
        "ending": "Lùi dần vào hậu cảnh khi Không Minh phá bỏ sự khống chế của Thế Gia Huyết Lân rời khỏi Tàng Đá Hoang Khư.",
        "chapters": [1, 2, 9],
    },
    {
        "id": "lan-thac",
        "name": "Lân Thác",
        "aliases": ["Trưởng lão Lân Thác"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Trưởng lão Thế Gia Huyết Lân tại Tàng Đá Hoang Khư",
        "realm": "Tộc lão Huyết Mạch",
        "info": "Kẻ tuyên án Không Minh là 'Vô Huyết Phàm Thân' ở Ch.1 và lén hợp tác cùng sứ giả Xích Huyết Tông bóc lột lao dịch dưới Phế Khu Đá Đen.",
        "journey": "Che giấu nhánh linh mạch hoang cổ rò rỉ dưới tầng đá thứ bảy.",
        "ending": "Âm mưu bóc lột tại Tàng Đá Hoang Khư bị phá sản khi Không Minh làm chủ Hoang Khí và rời vùng biên cảnh.",
        "chapters": [1, 2, 68],
    },
    {
        "id": "tan-khoi-ht",
        "name": "Tần Khôi",
        "aliases": ["Đại Trưởng Lão Tần Khôi", "Tần tộc trưởng"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Đại Trưởng Lão tại Cổ Mạch Thành ủng hộ người Vô Huyết",
        "realm": "Huyết Mạch Thức Tỉnh (quay về ủng hộ Hoang Đạo)",
        "info": "Bậc trưởng lão chính trực ở Cửu Châu Hoang Vực, dốc lòng bảo bọc các thiếu niên vô huyết học tập phương pháp của Không Minh.",
        "journey": "Cùng cháu nội Tần Hiên dẫn dắt lực lượng vô huyết tại Cổ Mạch Thành vượt qua đại họa Bắc Minh Uyên.",
        "ending": "Nhận lại di sản tấm bia đá Hoang Tổ Sơ Bản Tổng Cương trên Đỉnh Bắc Minh Uyên (Ch.491–500) để giữ lửa Hoang Đạo cho Cửu Châu Hoang Vực.",
        "chapters": [410, 480, 500],
    },
    {
        "id": "huyet-sat-dan-chu",
        "name": "Chấp Pháp Đàn Chủ Huyết Sát",
        "aliases": ["Huyết Sát", "Huyết Sát Đàn Chủ"],
        "tier": "phan-dien",
        "category": "nhan-vat",
        "role": "Đàn Chủ chấp pháp Huyết Mạch Thần Điện",
        "realm": "Hoang Tôn Trung Kỳ",
        "info": "Kẻ giăng chín cây Cửu U Huyết Tỏa Trụ phục kích Không Minh và Thẩm Thanh Y ngay trước Cổng Truyền Tống Cổ Trung Châu ở Ch.491–500.",
        "journey": "Âm mưu đảo ngược lực hút không gian để tiêu diệt Không Minh trước khi chàng bước sang Đại Lục Trung Tâm.",
        "ending": "Bị Không Minh vạch trần và nghiền nát cạm bẫy trước khi bước qua cổng cổ tiến vào Đại Lục Trung Tâm ở Ch.500.",
        "chapters": [491, 500],
    },
    {
        "id": "hoang-dao-thap-nhi-canh",
        "name": "Hoang Đạo Thập Nhị Cảnh (12 Cảnh Giới Hoang Tổ)",
        "aliases": [
            "tu vi Hoang Tổ",
            "12 cảnh giới",
            "12 cảnh giới Hoang Tổ",
            "cảnh giới Hoang Tổ",
            "Hoang Đạo",
            "Hoang Vương",
            "Trảm Cổ",
            "Kiếp Thánh",
            "Tạo Pháp",
            "Hoang Phẩm",
            "Tam Thập Lục Bộ Hoang Phẩm",
        ],
        "tier": "quy-tac",
        "category": "quy-tac",
        "role": "Hệ thống 12 cảnh giới hai chữ do Không Minh khai sáng trước kỷ nguyên Tổ Long & Vương Chiêu Quân",
        "realm": "12 Bậc: Phàm Thân → Hoang Tổ",
        "info": "Hoang Đạo Thập Nhị Cảnh (12 bậc đúng 2 chữ/bậc, tách biệt hoàn toàn với Luyện Khí → Tiên Đế của hạ vị diện): (1) Phàm Thân (rèn gân cốt vô huyết), (2) Dẫn Hoang (mở 9 khiếu), (3) Ngưng Văn (khắc Hoang Văn xương tủy), (4) Khai Mạch (12 kinh mạch nhân tạo), (5) Tạo Pháp (lập Hoàng–Huyền–Địa–Thiên Phẩm), (6) Hoang Vương (thai nghén Hoang Phẩm sơ khai), (7) Hoang Tôn (chấn động tinh vực), (8) Trảm Cổ (chặt xiềng xích Cổ Thần), (9) Phá Giới (xé giới bích, truyền đạo hạ giới), (10) Kiếp Thánh (cửu kiếp niết bàn Kiếp Hải), (11) Thánh Tổ (ngưng Đạo Quả Hoang Nguyên), (12) Hoang Tổ (hoàn thiện Tam Thập Lục Bộ Hoang Phẩm, phong ấn Hắc Ám).",
        "journey": "Tại Thái Sơ Hoang Giới trước khi có hệ thống công pháp hậu thế, vạn tộc chỉ phụ thuộc Huyết Mạch Trời Ban. Không Minh lần lượt chứng ngộ 12 cảnh giới này để đập tan Huyết Mạch Thần Điện & Cổ Thần Giám Sát.",
        "ending": "Từ bậc Phá Giới và Hoang Tổ, mảnh đạo văn cùng Tam Thập Lục Bộ Hoang Phẩm rơi qua khe nứt vị diện xuống Thánh Linh Tiên Vực, đặt nền móng cho mọi công pháp từ thời Tổ Long đến Vương Chiêu Quân.",
        "chapters": [1, 100, 200, 300, 396, 400, 494, 500],
    },
]

CURATED_TO_LONG = [
    {
        "id": "ngao-thuong-khung",
        "name": "Ngao Thương Khung",
        "aliases": ["Hồng Hoang Tổ Long", "Tổ Long Ngao Thương Khung"],
        "tier": "chinh",
        "category": "nhan-vat",
        "role": "Nhân vật chính bộ Tổ Long · Vị Hồng Hoang Tổ Long thời Vương Chiêu Quân (Kỷ Nguyên Trước)",
        "realm": "Giao Long hỗn tạp → Hồng Hoang Tổ Long (Bậc 16)",
        "info": "Chung vị diện và vũ trụ với Vương Chiêu Quân nhưng sống ở Kỷ Nguyên Thái Cổ Hoàng Kim Kỷ — thời Thánh Linh Đạo Thụ vẫn còn nguyên vẹn tỏa bóng rợp khắp Tam Giới.",
        "journey": "Từ một con Giao Long mang huyết mạch hỗn tạp nơi Đông Hải trải qua muôn vàn kiếp nạn tranh bá cùng Tổ Phượng, Kim Ô, Côn Bằng, Kỳ Lân và Nhân Hoàng Hiên Viên Vô Cực, ngưng tụ Tử Tiêu Thần Lôi và Tổ Long Uy Áp chứng đạo Bậc 16, rồi tham chiến Đại Kiếp Kỷ Nguyên IV chống Hư Vô Kiếp Chủ Lạc Uyên.",
        "ending": "Trầm miên dưới đáy Đông Hải Long Cung sau đại kiếp; mảnh Vảy Nghịch Lân Tổ Long của ngài trôi vào Tầng 8 Tháp Vô Cực đánh thức huyết mạch cho Tiểu Thanh ở Chương 223 bộ Truyền Kỳ Thánh Linh.",
        "chapters": [223],
    },
    {
        "id": "hien-vien-vo-cuc",
        "name": "Hiên Viên Vô Cực",
        "aliases": ["Thái Cổ Nhân Hoàng"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Nhân Tộc Kỷ Nguyên Thái Cổ · Bằng hữu thời đại Tổ Long",
        "realm": "Thái Cổ Nhân Hoàng (Bậc 16)",
        "info": "Bậc Thủy Tổ dẫn dắt Nhân Tộc vượt qua thời kỳ yếu ớt để sánh vai cùng Ngũ Đại Thú Tổ và Tiên – Thánh Linh tại Thái Cổ Hoàng Kim Kỷ.",
        "journey": "Cùng Ngao Thương Khung và các Thủy Tổ khác định lập trật tự Tam Giới và nghênh chiến thế lực Hư Vô Kỷ Nguyên IV.",
        "ending": "Lưu lại pho tượng đá truyền thừa tại Thượng Thanh Kiếm Trủng và dòng máu Hoang Cổ Thánh Thể cho hậu duệ Hiên Viên Thanh Phong.",
        "chapters": [1000],
    },
    {
        "id": "to-phuong",
        "name": "Tổ Phượng",
        "aliases": ["Nam Minh Chu Tước Chi Tổ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Phượng Tộc · Kình địch và đồng minh của Tổ Long",
        "realm": "Tổ Phượng (Bậc 16)",
        "info": "Chúa tể ngọn lửa Niết Bàn bất diệt tại Nam Minh Ly Hỏa Trận, sở hữu Bất Tử Thần Phượng Huyết.",
        "journey": "Tranh bá rồi liên minh cùng Ngao Thương Khung chống lại làn sóng xâm thực của Ma Đạo cực đoan.",
        "ending": "Tàn hỏa rơi xuống tạo thành Địa Hỏa Luyện Ngục và Nam Minh Ly Hỏa Trận, lưu truyền huyết mạch cho Hỏa Linh Nhi và Phượng Linh Nhi đời sau.",
        "chapters": [74, 1280],
    },
    {
        "id": "kim-o-thuy-to",
        "name": "Kim Ô Thủy Tổ",
        "aliases": ["Thiên Yêu Tổ Đế", "Đại Nhật Kim Ô"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Kim Ô Tộc Kỷ Nguyên Thái Cổ",
        "realm": "Thiên Yêu Tổ Đế (Bậc 16)",
        "info": "Hóa thân mặt trời ba chân mang Thái Dương Chân Hỏa hủy diệt, từng cùng Phượng Tộc tham chiến tạo nên tầng địa tâm nóng rực.",
        "journey": "Xuất hiện trong thời đại tranh bá của Ngao Thương Khung trước khi Hậu Duệ Phù Tang Kim Ô Triều xung đột với Tinh Linh Tộc.",
        "ending": "Truyền thừa huyết mạch Thái Dương Chân Hỏa cho Thánh Tử Hỏa Vô Kỵ kỷ nguyên Vương Chiêu Quân.",
        "chapters": [],
    },
    {
        "id": "con-bang-thuy-to",
        "name": "Côn Bằng Thủy Tổ",
        "aliases": ["Thiên Cơ Ngư Ông", "Côn Đế"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Côn Bằng Tộc · Cố nhân thời Tổ Long",
        "realm": "Côn Bằng Tổ Đế (Bậc 16)",
        "info": "Dưới biển là Côn, trên trời là Bằng — nắm giữ cực tốc vô song và Bắc Minh Côn Bằng Huyết.",
        "journey": "Chiến hữu ẩn nhẫn sáng suốt bên cạnh Ngao Thương Khung thời Thái Cổ.",
        "ending": "Ẩn danh làm Lão Ngư Thanh Phong ngồi câu cá bên Đầm Linh Ngư suốt nhiều kỷ nguyên để dẫn dắt thế hệ Vương Chiêu Quân.",
        "chapters": [22, 1999],
    },
    {
        "id": "ky-lan-thuy-to",
        "name": "Kỳ Lân Thủy Tổ",
        "aliases": ["Ngũ Sắc Kỳ Lân Tổ"],
        "tier": "co-nhan",
        "category": "nhan-vat",
        "role": "Thủy Tổ Kỳ Lân Tộc · Thụy thú bảo hộ cân bằng Tứ Tượng",
        "realm": "Kỳ Lân Tổ Đế (Bậc 16)",
        "info": "Nắm giữ Ngũ Sắc Kỳ Lân Huyết phòng ngự và phản chấn tuyệt đối, tọa trấn trung tâm Tứ Tượng thời đại Tổ Long.",
        "journey": "Đồng hành cùng Ngao Thương Khung giữ thăng bằng linh mạch Tam Giới trước Kỷ Nguyên IV.",
        "ending": "Huyết mạch lai lưu truyền tới Nham Thần Vương Thạch Cửu Trọng ở kỷ nguyên sau.",
        "chapters": [11, 1744],
    },
]

# Non-character proper noun filters (places, techniques, realms, sects, items)
NON_PERSON_TERMS = {
    "Hạ Giới", "Thượng Giới", "Tiên Giới", "Ngoại Giới", "Tam Giới", "Trung Giới", "Phàm Giới",
    "Thái Sơ Hoang Giới", "Thánh Linh Tiên Vực", "Tân Tiên Giới", "Biên Vực Tiên Giới",
    "Làng Hoa Thánh", "Cây Hoa Thánh", "Hoa Thánh", "Thanh Phong Trấn", "Thanh Phong Kiếm",
    "Thanh Phong Kiếm Phái", "Thanh Phong Sơn", "Thiên Lâm Thành", "Thiên Lâm Ngoại Thành",
    "Thiên Lâm Nội Thành", "Quảng Trường Bạch Ngọc", "Cổng Thành Bạch Ngọc", "Bạch Ngọc Đài",
    "Tháp Vô Cực", "Cổng Tháp Vô Cực", "Nhà Hội Đồng Thủ Hộ", "Hội Đồng Thủ Hộ",
    "Bách Thảo Cốc", "Thương Hội Phách Châu", "Vạn Bảo Lâu", "Thông Linh Các", "Chợ Đen Vô Diện",
    "Địa Mạch Hắc Uyên", "Hắc Uyên", "Rừng Hắc Mộc", "Khu Mỏ Tinh Thạch", "Đầm Linh Ngư",
    "Đầm Bích Thủy", "Xưởng Rèn Hỏa Lò", "Hỏa Mạch Cốc", "Suối Nguồn Sinh Khí", "Hắc Phong Hạp",
    "Đại Sảnh Khởi Nguyên", "Luận Đạo Đài", "Phúc Địa Bế Quan", "Vạn Tượng Đạo Viện",
    "Thượng Thanh Kiếm Trủng", "Nam Minh Ly Hỏa Trận", "Cửu Thiên Lôi Trì", "Thánh Linh Thần Điện",
    "Huyết Sát Đường", "Vô Ảnh Minh", "Tứ Đại Thánh Địa", "Bát Đại Gia Tộc", "Thập Tam Thủy Tổ",
    "Thập Tam Tộc", "Ngũ Hành Tông", "Tứ Linh Các", "Tứ Tượng Cốc", "Thú Hồn Giáo",
    "Tu La Cổ Gia", "Hiên Viên Gia", "Bạch Ngọc Thế Gia", "Bạch Ngọc Trắc Viện", "Lý Gia", "Tần Gia",
    "Tinh Linh Vương Đình", "Nam Minh Hỏa Triều", "Đông Hải Long Cung", "Kim Ô Triều",
    "Thanh Linh Minh", "Hắc Thủy Bang", "Lưu Ly Cổ Viện", "Thiên Cơ Các", "Đỉnh Vạn Lôi Đài",
    "Phế Thành Thanh Vân", "Cổ Trấn Tiên Vực", "Hoang Nguyên Vỡ", "Quy Khư Chi Môn",
    "Đại Dương Chư Thiên", "Tâm Đạo Thụ", "Thánh Linh Đạo Thụ", "Công Ước Thánh Linh",
    "Thánh Linh Đạo Chủng", "Luyện Linh Tụ Ma Đại Trận", "Huyết Nguyệt Đại Trận", "Tâm Ma Ảo Cảnh",
    "Huyết Sát Ma Đao", "Truy Hồn Phi Kiếm", "Kiếm Tâm Thông Minh", "Bản Mệnh Hào Quang",
    "Thanh Tâm Thảo", "Đan Độc Biến Dị", "Tụ Khí Đan", "Trúc Cơ Đan", "Thông Mạch Đan",
    "Khai Khiếu Đan", "Thanh Vân Huyền Bào", "Bạch Ngọc Thanh Vân Tiên Bào",
    "Tử Lôi Huyền Thanh Trường Bào", "Cửu Tiêu Kim Lôi Tiên Y", "Thượng Thanh Tinh Hà Tiên Bào",
    "Thánh Linh Hỗn Nguyên Đế Bào", "Thanh Ngọc Liên Quan", "Linh Thể", "Phàm Thể", "Kiếm Thể",
    "Hoang Cổ Thánh Thể", "Hoang Cổ Bá Thể", "Thái Âm Thể", "Thái Dương Thể", "Bất Diệt Thánh Thể",
    "Luyện Khí", "Trúc Cơ", "Kết Đan", "Kim Đan", "Nguyên Anh", "Hóa Thần", "Phản Hư",
    "Độ Kiếp", "Đại Thừa", "Chân Tiên", "Kim Tiên", "Thái Ất Chân Tiên", "Đại La Kim Tiên",
    "Thiên Tiên", "Tiên Tôn", "Tiên Vương", "Tiên Đế", "Vạn Cổ Đế Tôn", "Siêu Thoát Giả",
    "Tàng Đá Hoang Khư", "Rừng Đá Đen", "Phế Khu Đá Đen", "Tế Đàn Huyết Thạch", "Thế Gia Huyết Lân",
    "Xích Huyết Tông", "Cổ Hoang Thành", "Thung Lũng Khói Xám", "Hẻm Núi Độc Chướng",
    "Lò Rèn Tàn Hoang", "Cửu Châu Hoang Vực", "Bắc Minh Uyên", "Bách Dược Cốc", "Cổ Tàng Đạo Viện",
    "Huyết Mạch Thần Điện", "Cổ Thần Giám Sát", "Hắc Ám Thực Giới", "Đại Lục Trung Tâm",
    "Cổng Truyền Tống Cổ Trung Châu", "Thái Sơ Hoang Khí", "Vô Huyết Phàm Thân", "Hoang Phẩm",
    "Thiên Phẩm", "Địa Phẩm", "Huyền Phẩm", "Hoàng Phẩm", "Linh Khí", "Bảo Khí",
    "Tiên Phẩm", "Hỗn Độn Linh Bảo", "Kiếm Đạo", "Huyết Đạo", "Lôi Đạo", "Thời Đạo",
    "Hư Không Đạo", "Tịch Diệt Đạo", "Lôi Kiếm Đạo", "Hoang Tổ Sơ Bản Tổng Cương",
    "Ngự Kiếm Phi Hành", "Ngự Kiếm Hộ Thân", "Kiếm Khí Quyết", "Dưỡng Kiếm Quyết",
    "Thổ Nạp", "Dưỡng Sinh Thổ Nạp", "Thần Thức", "Linh Thạch", "Phách Châu", "Thánh Tinh",
    "Bạch Ngọc", "Bạch Hổ", "Thanh Long", "Chu Tước", "Huyền Vũ", "Lưu Ly Cổ",
    "Huyết Mạch", "Huyết Phàm", "Huyết Phàm Thân", "Huyết Mạch Thần", "Huyết Thần Đỉnh",
    "Huyết Tông", "Huyết Vệ", "Huyết Lân", "Huyết Sát", "Huyết Ảnh", "Huyết Đằng",
    "Phong Kiếm Bảo", "Kim Linh Đỉnh", "Vương Thạch Cửu", "Phong Võ Đài", "Huyết Yên Đạn",
}

SURNAMES = (
    "Trần", "Nguyễn", "Lý", "Tần", "Lâm", "Vương", "Hỏa", "Thạch", "Bạch", "Lục",
    "Dạ", "Huyết", "Triệu", "Chu", "Trương", "Lưu", "Tống", "Mạc", "Lệ", "Tạ",
    "Vệ", "Phong", "Kim", "Tô", "Phượng", "Ngao", "Hàn", "Tiêu", "Cố", "Diệp",
    "Thẩm", "Thiết", "Mặc", "Lân", "Thương", "Âm", "Vũ", "Sở", "Đường", "Dương",
    "Âu Dương", "Mộ Dung", "Hiên Viên", "Gia Cát", "Công Tôn", "Độc Cô", "Thượng Quan",
)
TITLE_PREFIXES = (
    "lão tổ", "trưởng lão", "nhị trưởng lão", "đại trưởng lão", "tộc trưởng",
    "tông chủ", "phó tông chủ", "chưởng môn", "cốc chủ", "đường chủ", "bang chủ",
    "đàn chủ", "các chủ", "điện chủ", "gia chủ", "thiếu chủ", "công tử", "tiểu thư",
    "thánh nữ", "thánh tử", "chấp sự", "đại chấp sự", "đội trưởng", "đội phó",
    "thủ vệ", "lính gác", "hộ vệ", "sứ giả", "chưởng quỹ", "tiểu đồng", "tiều phu",
    "thợ mỏ", "ngư dân", "thương nhân", "cai mỏ", "dược đồng", "trọng tài",
    "đầu mục", "thủ lĩnh", "thống lĩnh", "chủ quán", "lão trượng", "lão ông",
    "lão bà", "lão giả", "lão tán tiên", "tán tiên", "tán tu", "sư huynh",
    "sư đệ", "sư tỷ", "sư muội", "tiền bối", "đạo hữu", "tôn giả", "chân nhân",
)

BAD_END_WORDS = {
    "của", "và", "là", "nhưng", "mà", "nên", "thì", "với", "từ", "tại", "trong",
    "ngoài", "trên", "dưới", "này", "kia", "ấy", "đó", "đây", "vừa", "đang",
    "đã", "sẽ", "cũng", "vẫn", "còn", "lại", "không", "chưa", "chỉ", "rất",
    "hơn", "nhất", "khi", "lúc", "nếu", "vì", "bởi", "cho", "đến", "về",
    "nói", "hỏi", "đáp", "nhìn", "thấy", "cười", "gật", "lắc", "bước", "đứng",
    "ngồi", "nằm", "chạy", "lao", "vung", "rút", "cầm", "giữ", "bị", "được",
    "bị", "hay", "hoặc", "tuy", "dù", "sau", "trước", "giữa", "bên", "cạnh",
    "Kỳ", "Tầng", "Bậc", "Phẩm", "Đạo", "Trận", "Kiếm", "Đan", "Thạch", "Thành",
    "Sơn", "Cốc", "Điện", "Đường", "Bang", "Phái", "Gia", "Tộc", "Giới", "Tháp",
    "Môn", "Lâu", "Các", "Viện", "Quán", "Hạp", "Đàm", "Lâm", "Khư", "Uyên",
    "Bảo", "Đỉnh", "Đài", "Đạn", "Tông", "Mạch", "Thần", "Thân", "Thể",
    "Đàn", "Đại", "Đá", "Đình", "Trủng", "Cổ",
}

# Build linear patterns (strict Vietnamese uppercase range, avoiding lowercase accented letters inside À-Ỹ)
VI_UPPER = "A-ZĐÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴ"
VI_LOWER = "a-zđàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ"
TITLE_ALT = "|".join(sorted((re.escape(t) for t in TITLE_PREFIXES), key=len, reverse=True))
SURNAME_ALT = "|".join(sorted((re.escape(s) for s in SURNAMES), key=len, reverse=True))
CAP_WORD = rf"[{VI_UPPER}][{VI_LOWER}]+"
NAMED_PAT = re.compile(rf"(?:{TITLE_ALT})\s+({CAP_WORD}(?:\s+{CAP_WORD}){{1,2}})")
SURNAME_PAT = re.compile(rf"\b((?:{SURNAME_ALT})\s+{CAP_WORD}(?:\s+{CAP_WORD})?)\b")
PASSERBY_PAT = re.compile(
    rf"\b([Vv]iên\s+đội\s+trưởng\s+thủ\s+vệ|[Ll]ão\s+chủ\s+quán|[Ll]ão\s+tán\s+tiên|"
    rf"[Ll]ão\s+thợ\s+mỏ\s+{CAP_WORD}(?:\s+{CAP_WORD})?|"
    rf"[Tt]ên\s+hộ\s+vệ(?:\s+{CAP_WORD})?|[Gg]ã\s+đàn\s+ông\s+mặc\s+áo\s+choàng\s+xám|"
    rf"[Cc]hấp\s+sự\s+(?:áo\s+đỏ|áo\s+xám|trung\s+niên)|[Ll]ão\s+ông\s+giữ\s+cổng|"
    rf"[Tt]ên\s+trinh\s+sát(?:\s+có\s+vết\s+sẹo)?|[Hh]ai\s+tên\s+lính\s+gác|"
    rf"[Ss]ứ\s+giả\s+(?:Xích\s+Huyết\s+Tông|Hành\s+Viện\s+Chấp\s+Pháp|Thần\s+Điện))\b"
)


def strip_acc(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    nfd = unicodedata.normalize("NFD", s)
    return "".join(c for c in nfd if unicodedata.category(c) != "Mn").lower()


def clean_sentence(s: str, max_len: int = 230) -> str:
    s = re.sub(r"\*+([^*\n]+)\*+", r"\1", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) > max_len:
        s = s[: max_len - 1].rsplit(" ", 1)[0] + "…"
    return s


def is_valid_person_name(name: str, curated_norm: set) -> bool:
    name = name.strip()
    if not name or name in NON_PERSON_TERMS:
        return False
    norm = strip_acc(name)
    if norm in curated_norm or any(cn.startswith(norm + " ") for cn in curated_norm):
        return False
    words = name.split()
    if len(words) < 2 or len(words) > 4:
        return False
    if words[-1] in BAD_END_WORDS or words[0] in BAD_END_WORDS:
        return False
    if any(t.lower() in norm for t in ("chu giai", "chuong ", "quyen ", "phan ", "tien vuc", "hoang dao", "bac ", "nam ", "dong ", "tay ")):
        return False
    for bad_suf in (" Kiếm", " Đao", " Thảo", " Đan", " Thạch", " Môn", " Thành", " Sơn", " Cốc", " Điện", " Đường", " Bang", " Phái", " Tháp", " Giới", " Lâu", " Các", " Viện", " Uyên", " Hạp", " Trận", " Văn", " Ấn", " Phù", " Giáp", " Khí", " Đỉnh", " Đài", " Bảo", " Tông", " Mạch", " Quyết", " Bộ", " Thế", " Lệ", " Phủ", " Trì", " Cung"):
        if name.endswith(bad_suf):
            return False
    return True


def infer_role_from_context(name: str, sent: str) -> str:
    low = sent.lower()
    checks = [
        ("chưởng môn", "Chưởng Môn tông môn"),
        ("tông chủ", "Tông Chủ thế lực tu tiên"),
        ("trưởng lão", "Trưởng Lão thế lực / gia tộc"),
        ("gia chủ", "Gia Chủ thế gia"),
        ("tộc trưởng", "Tộc Trưởng bộ tộc"),
        ("chấp sự", "Chấp Sự phụ trách"),
        ("đội trưởng", "Đội Trưởng tuần tra / thủ vệ"),
        ("thủ vệ", "Thủ Vệ canh gác"),
        ("lính gác", "Lính Gác cửa thành / cổ trấn"),
        ("hộ vệ", "Hộ Vệ thế gia"),
        ("sứ giả", "Sứ Giả truyền lệnh"),
        ("đầu mục", "Đầu Mục đội quân / trinh sát"),
        ("trinh sát", "Trinh Sát tiền tuyến"),
        ("công tử", "Công Tử thế gia"),
        ("thiếu chủ", "Thiếu Chủ thế gia"),
        ("đệ tử", "Đệ Tử tông môn"),
        ("tán tiên", "Tán Tiên lưu lạc"),
        ("tán tu", "Tán Tu giang hồ"),
        ("chủ quán", "Chủ Quán thương phường"),
        ("dược đồng", "Dược Đồng y cốc"),
        ("thợ mỏ", "Thợ Mỏ địa mạch"),
        ("lão ông", "Trưởng bối địa phương"),
    ]
    for kw, label in checks:
        if kw in low:
            return label
    return "Nhân vật phụ / khách qua đường"


def infer_ending_from_sentence(last_sent: str, first_ch: int, last_ch: int) -> str:
    low = last_sent.lower()
    if any(k in low for k in ("chết", "tử trận", "chém chết", "ngã gục", "đứt hơi", "mạng vong", "tan xác", "đầu lìa", "bỏ mạng", "hồn phi", "tự hủy", "tro bụi")):
        return f"Ngã xuống / bị đánh bại tại Chương {last_ch}: \"{clean_sentence(last_sent, 180)}\""
    if any(k in low for k in ("trốn", "tháo chạy", "chạy trối chết", "rút lui", "lẩn trốn", "rời đi")):
        return f"Rút lui hoặc bỏ trốn khỏi hiện trường ở Chương {last_ch}: \"{clean_sentence(last_sent, 180)}\""
    if any(k in low for k in ("bắt giữ", "bắt sống", "trói", "áp giải", "giam", "phế")):
        return f"Bị khống chế / xử lý tại Chương {last_ch}: \"{clean_sentence(last_sent, 180)}\""
    if first_ch == last_ch:
        return f"Nhân vật thoáng qua tại Chương {last_ch}; hoàn tất vai trò làm nền cảnh giới và lui về hậu cảnh: \"{clean_sentence(last_sent, 180)}\""
    return f"Lần cuối xuất hiện ở Chương {last_ch}: \"{clean_sentence(last_sent, 180)}\""


def scan_novel_characters(phan_dir: Path, curated_list: list, max_extracted: int = 850):
    curated_norm = set()
    curated_match_tokens = []
    for c in curated_list:
        all_names = [c["name"]] + c.get("aliases", [])
        toks = []
        for nm in all_names:
            nrm = strip_acc(nm)
            curated_norm.add(nrm)
            if len(nm.split()) >= 2:
                toks.append((nm, nrm))
        curated_match_tokens.append((c["id"], toks))

    by_chapter = defaultdict(list)
    curated_ch_map = defaultdict(set)
    extracted = {}

    for f in sorted(phan_dir.glob("quyen_*.md")):
        raw = f.read_text(encoding="utf-8").replace("\r\n", "\n")
        matches = list(CH_SPLIT_PAT.finditer(raw))
        for idx, m in enumerate(matches):
            ch_num = int(m.group(1))
            start = m.end()
            end = matches[idx + 1].start() if idx + 1 < len(matches) else len(raw)
            body = raw[start:end]

            # Track curated presence by chapter
            body_norm = strip_acc(body)
            for cid, toks in curated_match_tokens:
                if any(nrm in body_norm for _, nrm in toks):
                    curated_ch_map[cid].add(ch_num)
                    by_chapter[str(ch_num)].append(cid)

            # Extract minor / passerby entities linearly per paragraph
            for para in body.split("\n\n"):
                ps = para.strip()
                if not ps or ps.startswith(">") or ps.startswith("#") or ps == "* * *" or ps == "---":
                    continue
                # Split sentences quickly without complex regex
                sents = re.split(r"(?<=[.!?…])\s+", ps)
                for sent in sents:
                    found_names = []
                    for pm in NAMED_PAT.finditer(sent):
                        nm = pm.group(1).strip()
                        if is_valid_person_name(nm, curated_norm):
                            found_names.append((nm, False))
                    for pm in SURNAME_PAT.finditer(sent):
                        nm = pm.group(1).strip()
                        if is_valid_person_name(nm, curated_norm):
                            found_names.append((nm, False))
                    for pm in PASSERBY_PAT.finditer(sent):
                        raw_p = re.sub(r"\s+", " ", pm.group(1)).strip()
                        disp_p = raw_p[0].upper() + raw_p[1:]
                        # Scope unnamed passerby to chapter if generic (no proper name inside)
                        has_cap_tail = bool(re.search(r"\s[A-ZÀ-Ỹ][a-zà-ỹ]+$", raw_p))
                        key_name = disp_p if has_cap_tail else f"{disp_p} (Ch.{ch_num})"
                        found_names.append((key_name, True))

                    seen_in_sent = set()
                    for nm, is_passerby in found_names:
                        nkey = strip_acc(nm)
                        if nkey in seen_in_sent:
                            continue
                        seen_in_sent.add(nkey)
                        eid = "ext-" + re.sub(r"[^a-z0-9]+", "-", nkey).strip("-")
                        if eid not in extracted:
                            extracted[eid] = {
                                "id": eid,
                                "name": nm,
                                "aliases": [],
                                "tier": "qua-duong" if is_passerby else "phu",
                                "category": "nhan-vat",
                                "role": infer_role_from_context(nm, sent),
                                "firstCh": ch_num,
                                "lastCh": ch_num,
                                "chapters": [ch_num],
                                "count": 1,
                                "firstSent": sent,
                                "midSent": "",
                                "lastSent": sent,
                            }
                        else:
                            rec = extracted[eid]
                            rec["count"] += 1
                            rec["lastCh"] = ch_num
                            rec["lastSent"] = sent
                            if ch_num not in rec["chapters"]:
                                rec["chapters"].append(ch_num)
                                if not rec["midSent"] and len(rec["chapters"]) >= 2:
                                    rec["midSent"] = sent
                        if eid not in by_chapter[str(ch_num)]:
                            by_chapter[str(ch_num)].append(eid)

    # Filter noise: keep named people seen >=2 times OR with clear title role, plus Ch.72/Ch.11/passerby entries
    filtered = []
    for rec in extracted.values():
        # Filter single-occurrence un-titled surname hits unless passerby
        if rec["count"] == 1 and rec["tier"] == "phu" and rec["role"] == "Nhân vật phụ / khách qua đường":
            continue
        first_s = clean_sentence(rec["firstSent"], 190)
        mid_s = clean_sentence(rec["midSent"], 170) if rec["midSent"] else ""
        last_s = clean_sentence(rec["lastSent"], 190)
        if rec["firstCh"] == rec["lastCh"]:
            journey_txt = f"Xuất hiện tại Chương {rec['firstCh']} ({rec['count']} lần nhắc): \"{first_s}\""
        else:
            mid_part = f" Giữa chặng có dấu ấn: \"{mid_s}\"" if mid_s else ""
            journey_txt = (
                f"Xuất hiện từ Chương {rec['firstCh']} đến Chương {rec['lastCh']} "
                f"({len(rec['chapters'])} chương, {rec['count']} lượt nhắc): \"{first_s}\"{mid_part}"
            )
        filtered.append({
            "id": rec["id"],
            "name": rec["name"],
            "aliases": rec["aliases"],
            "tier": rec["tier"] if len(rec["chapters"]) >= 2 else "qua-duong",
            "category": "nhan-vat",
            "role": rec["role"],
            "firstCh": rec["firstCh"],
            "lastCh": rec["lastCh"],
            "chapters": rec["chapters"][:8],
            "count": rec["count"],
            "info": f"{rec['role']} xuất hiện lần đầu tại Chương {rec['firstCh']}: \"{first_s}\"",
            "journey": journey_txt,
            "ending": infer_ending_from_sentence(rec["lastSent"], rec["firstCh"], rec["lastCh"]),
        })

    # Prioritize higher counts and named/passerby quality, cap to keep bundle compact
    filtered.sort(key=lambda x: (-x["count"], x["firstCh"], x["name"]))
    kept = filtered[:max_extracted]
    kept_ids = {x["id"] for x in kept}

    # Prune by_chapter to only curated + kept extracted IDs
    curated_ids = {c["id"] for c in curated_list}
    clean_by_ch = {}
    for ch_str, id_list in by_chapter.items():
        clean_ids = [cid for cid in id_list if cid in curated_ids or cid in kept_ids]
        if clean_ids:
            clean_by_ch[ch_str] = clean_ids[:24]

    # Merge discovered chapter milestones into curated items (keeping manual milestones first)
    enriched_curated = []
    for c in curated_list:
        c_copy = dict(c)
        if c_copy.get("category") == "nhan-vat":
            found_chs = sorted(curated_ch_map.get(c_copy["id"], set()))
            merged = list(c_copy.get("chapters", []))
            for ch in found_chs:
                if ch not in merged and len(merged) < 12:
                    merged.append(ch)
            c_copy["chapters"] = sorted(merged) if merged else []
            c_copy["mentionCount"] = len(found_chs)
        enriched_curated.append(c_copy)

    return enriched_curated, kept, clean_by_ch


def dump_safe_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def build_all_chatbot_dbs():
    WEB_DATA_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        ("truyen-ky-thanh-linh", "chatbot-tttl.js", NOVEL_DIR, CURATED_TTTL, 900),
        ("hoang-to", "chatbot-hoang-to.js", HOANG_TO_DIR, CURATED_HOANG_TO, 350),
        ("to-long", "chatbot-to-long.js", None, CURATED_TO_LONG, 0),
    ]
    report = []
    for slug, out_name, phan_dir, curated, cap in specs:
        if phan_dir is not None and phan_dir.exists():
            enr_curated, ext_list, by_ch = scan_novel_characters(phan_dir, curated, cap)
        else:
            enr_curated = [dict(c) for c in curated]
            ext_list = []
            by_ch = {"223": ["ngao-thuong-khung"]} if slug == "to-long" else {}

        payload_obj = {
            "slug": slug,
            "curated": enr_curated,
            "extracted": ext_list,
            "byChapter": by_ch,
        }
        js = (
            "window.TTTL_CHATBOT_DB=window.TTTL_CHATBOT_DB||{};"
            f'window.TTTL_CHATBOT_DB["{slug}"]={dump_safe_json(payload_obj)};\n'
        )
        out_path = WEB_DATA_DIR / out_name
        out_path.write_text(js, encoding="utf-8")
        report.append((slug, out_name, len(enr_curated), len(ext_list), len(by_ch), out_path.stat().st_size))
    return report


if __name__ == "__main__":
    rep = build_all_chatbot_dbs()
    total_sz = sum(r[5] for r in rep)
    print(f"CHATBOT DB BUILT OK (total {total_sz:,} bytes):")
    for slug, fn, nc, ne, nb, sz in rep:
        print(f"  [{slug}] {fn}: {nc} curated + {ne} extracted | {nb} chapter-indices | {sz:,} bytes")
