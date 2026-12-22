export interface DictEntry {
  zh: string;
  pinyin: string;
  vi: string;
  note?: string;
}

export const ZH_VI_DICT: Record<string, Omit<DictEntry, 'zh'>> = {
  // Đại từ & giao tiếp cơ bản
  '我': { pinyin: 'wǒ', vi: 'tôi, mình' },
  '你': { pinyin: 'nǐ', vi: 'bạn, anh/chị' },
  '您': { pinyin: 'nín', vi: 'ngài, ông/bà (kính ngữ)' },
  '他': { pinyin: 'tā', vi: 'anh ấy, ông ấy' },
  '她': { pinyin: 'tā', vi: 'cô ấy, chị ấy' },
  '它': { pinyin: 'tā', vi: 'nó (đồ vật, con vật)' },
  '我們': { pinyin: 'wǒmen', vi: 'chúng tôi, chúng ta' },
  '你們': { pinyin: 'nǐmen', vi: 'các bạn' },
  '他們': { pinyin: 'tāmen', vi: 'họ, bọn họ' },
  '大家': { pinyin: 'dàjiā', vi: 'mọi người' },
  '自己': { pinyin: 'zìjǐ', vi: 'bản thân, tự mình' },
  '別人': { pinyin: 'biérén', vi: 'người khác' },
  '請問': { pinyin: 'qǐngwèn', vi: 'xin hỏi' },
  '謝謝': { pinyin: 'xièxie', vi: 'cảm ơn' },
  '不客氣': { pinyin: 'bú kèqì', vi: 'không có gì, đừng khách sáo' },
  '不好意思': { pinyin: 'bù hǎoyìsi', vi: 'ngại quá, xin lỗi (khẩu ngữ Đài Loan rất phổ biến)' },
  '對不起': { pinyin: 'duìbuqǐ', vi: 'xin lỗi' },
  '沒關係': { pinyin: 'méi guānxi', vi: 'không sao đâu' },
  '歡迎': { pinyin: 'huānyíng', vi: 'hoan nghênh, chào đón' },
  '再見': { pinyin: 'zàijiàn', vi: 'tạm biệt' },
  '麻煩': { pinyin: 'máfán', vi: 'phiền, làm phiền, rắc rối' },
  '客氣': { pinyin: 'kèqì', vi: 'khách sáo, lịch sự' },

  // Trợ từ, liên từ & cấu trúc ngữ pháp Đương Đại
  '的': { pinyin: 'de', vi: 'của (trợ từ định ngữ)' },
  '得': { pinyin: 'de / děi', vi: 'được (bổ ngữ trình độ) / phải (děi)' },
  '地': { pinyin: 'de / dì', vi: 'một cách... (trợ từ trạng ngữ) / đất' },
  '了': { pinyin: 'le / liǎo', vi: 'rồi (hoàn thành / thay đổi trạng thái)' },
  '過': { pinyin: 'guò', vi: 'từng, đã từng (kinh nghiệm) / đi qua' },
  '著': { pinyin: 'zhe', vi: 'đang (trạng thái tiếp diễn)' },
  '嗎': { pinyin: 'ma', vi: 'à, không? (trợ từ nghi vấn)' },
  '呢': { pinyin: 'ne', vi: 'nhỉ, thì sao, đang...' },
  '吧': { pinyin: 'ba', vi: 'nhé, đi, chắc là (đề nghị / phỏng đoán)' },
  '啊': { pinyin: 'a', vi: 'à, nhé, đấy (trợ từ ngữ khí)' },
  '把': { pinyin: 'bǎ', vi: 'đem, lấy (câu chữ 把 nhấn mạnh tác động lên tân ngữ)' },
  '被': { pinyin: 'bèi', vi: 'bị, được (câu bị động)' },
  '比': { pinyin: 'bǐ', vi: 'so với (câu so sánh hơn)' },
  '跟': { pinyin: 'gēn', vi: 'với, cùng với, theo' },
  '和': { pinyin: 'hàn / hé', vi: 'và, cùng (Đài Loan thường đọc hàn)' },
  '還是': { pinyin: 'háishì', vi: 'hay là (câu hỏi chọn lựa) / vẫn cứ' },
  '或者': { pinyin: 'huòzhě', vi: 'hoặc là (câu trần thuật)' },
  '因為': { pinyin: 'yīnwèi', vi: 'bởi vì' },
  '所以': { pinyin: 'suǒyǐ', vi: 'cho nên, vì vậy' },
  '雖然': { pinyin: 'suīrán', vi: 'mặc dù' },
  '但是': { pinyin: 'dànshì', vi: 'nhưng, nhưng mà' },
  '可是': { pinyin: 'kěshì', vi: 'nhưng mà (khẩu ngữ)' },
  '不過': { pinyin: 'búguò', vi: 'tuy nhiên, nhưng mà (nhẹ nhàng hơn)' },
  '如果': { pinyin: 'rúguǒ', vi: 'nếu như' },
  '的話': { pinyin: 'dehuà', vi: 'nếu... thì (đặt cuối vế điều kiện)' },
  '只要': { pinyin: 'zhǐyào', vi: 'chỉ cần' },
  '只有': { pinyin: 'zhǐyǒu', vi: 'chỉ có' },
  '不但': { pinyin: 'búdàn', vi: 'không những' },
  '而且': { pinyin: 'érqiě', vi: 'mà còn' },
  '除了': { pinyin: 'chúle', vi: 'ngoài... ra' },
  '以外': { pinyin: 'yǐwài', vi: 'ra, bên ngoài (thường đi với 除了...以外)' },
  '既然': { pinyin: 'jìrán', vi: 'đã... thì, đã lỡ...' },
  '儘管': { pinyin: 'jǐnguǎn', vi: 'mặc dù, cứ việc' },
  '不管': { pinyin: 'bùguǎn', vi: 'bất kể, cho dù' },
  '無論': { pinyin: 'wúlùn', vi: 'bất luận, dù cho' },
  '否則': { pinyin: 'fǒuzé', vi: 'nếu không thì' },
  '於是': { pinyin: 'yúshì', vi: 'thế là, do đó' },
  '因此': { pinyin: 'yīncǐ', vi: 'vì vậy, do đó' },
  '另外': { pinyin: 'lìngwài', vi: 'ngoài ra, khác' },
  '此外': { pinyin: 'cǐwài', vi: 'hơn nữa, ngoài ra' },
  '一邊': { pinyin: 'yìbiān', vi: 'vừa... vừa...' },
  '越來越': { pinyin: 'yuèláiyuè', vi: 'càng ngày càng' },
  '越': { pinyin: 'yuè', vi: 'càng' },
  '不但...而且': { pinyin: 'búdàn...érqiě', vi: 'không những... mà còn' },

  // Phó từ, thời gian & mức độ
  '很': { pinyin: 'hěn', vi: 'rất' },
  '非常': { pinyin: 'fēicháng', vi: 'vô cùng, rất' },
  '特別': { pinyin: 'tèbié', vi: 'đặc biệt, rất' },
  '比較': { pinyin: 'bǐjiào', vi: 'tương đối, khá, so sánh' },
  '有點': { pinyin: 'yǒudiǎn', vi: 'hơi, có chút (thường mang sắc thái chê)' },
  '一點': { pinyin: 'yìdiǎn', vi: 'một chút' },
  '太': { pinyin: 'tài', vi: 'quá' },
  '真': { pinyin: 'zhēn', vi: 'thật, thật sự' },
  '最': { pinyin: 'zuì', vi: 'nhất' },
  '更': { pinyin: 'gèng', vi: 'càng, hơn nữa' },
  '都': { pinyin: 'dōu', vi: 'đều, cả' },
  '也': { pinyin: 'yě', vi: 'cũng' },
  '還': { pinyin: 'hái', vi: 'vẫn, còn' },
  '已經': { pinyin: 'yǐjīng', vi: 'đã, rồi' },
  '正在': { pinyin: 'zhèngzài', vi: 'đang' },
  '剛才': { pinyin: 'gāngcái', vi: 'vừa nãy, lúc nãy' },
  '剛剛': { pinyin: 'gānggāng', vi: 'vừa mới' },
  '馬上': { pinyin: 'mǎshàng', vi: 'ngay lập tức' },
  '立刻': { pinyin: 'lìkè', vi: 'lập tức' },
  '以前': { pinyin: 'yǐqián', vi: 'trước đây, trước khi' },
  '以後': { pinyin: 'yǐhòu', vi: 'sau này, sau khi' },
  '現在': { pinyin: 'xiànzài', vi: 'bây giờ, hiện tại' },
  '最近': { pinyin: 'zuìjìn', vi: 'gần đây, dạo này' },
  '將來': { pinyin: 'jiānglái', vi: 'tương lai' },
  '經常': { pinyin: 'jīngcháng', vi: 'thường xuyên' },
  '常常': { pinyin: 'chángcháng', vi: 'thường xuyên' },
  '偶爾': { pinyin: 'ǒuěr', vi: 'thỉnh thoảng, đôi khi' },
  '從來': { pinyin: 'cónglái', vi: 'từ trước đến nay' },
  '一直': { pinyin: 'yìzhí', vi: 'luôn luôn, suốt, đi thẳng' },
  '終於': { pinyin: 'zhōngyú', vi: 'cuối cùng cũng' },
  '原來': { pinyin: 'yuánlái', vi: 'hóa ra là, ban đầu' },
  '其實': { pinyin: 'qíshí', vi: 'thật ra, kỳ thực' },
  '突然': { pinyin: 'túrán', vi: 'đột nhiên, bỗng nhiên' },
  '大概': { pinyin: 'dàgài', vi: 'đại khái, khoảng chừng, chắc là' },
  '可能': { pinyin: 'kěnéng', vi: 'có thể, có lẽ' },
  '一定': { pinyin: 'yídìng', vi: 'nhất định, chắc chắn' },
  '當然': { pinyin: 'dāngrán', vi: 'đương nhiên, tất nhiên' },
  '果然': { pinyin: 'guǒrán', vi: 'quả nhiên' },
  '竟然': { pinyin: 'jìngrán', vi: 'không ngờ lại, vậy mà lại' },
  '簡直': { pinyin: 'jiǎnzhí', vi: 'quả thực là, hầu như' },
  '難怪': { pinyin: 'nánguài', vi: 'thảo nào, hèn gì' },
  '差不多': { pinyin: 'chàbuduō', vi: 'xấp xỉ, gần như, tạm ổn' },

  // Động từ thường gặp
  '是': { pinyin: 'shì', vi: 'là' },
  '有': { pinyin: 'yǒu', vi: 'có' },
  '沒有': { pinyin: 'méiyǒu', vi: 'không có, chưa' },
  '在': { pinyin: 'zài', vi: 'ở, tại, đang' },
  '去': { pinyin: 'qù', vi: 'đi' },
  '來': { pinyin: 'lái', vi: 'đến, tới' },
  '回': { pinyin: 'huí', vi: 'về, quay lại' },
  '看': { pinyin: 'kàn', vi: 'xem, nhìn, đọc, thăm' },
  '聽': { pinyin: 'tīng', vi: 'nghe' },
  '說': { pinyin: 'shuō', vi: 'nói' },
  '讀': { pinyin: 'dú', vi: 'đọc, học' },
  '寫': { pinyin: 'xiě', vi: 'viết' },
  '學': { pinyin: 'xué', vi: 'học' },
  '學習': { pinyin: 'xuéxí', vi: 'học tập' },
  '練習': { pinyin: 'liànxí', vi: 'luyện tập, bài tập' },
  '複習': { pinyin: 'fùxí', vi: 'ôn tập' },
  '預習': { pinyin: 'yùxí', vi: 'chuẩn bị bài trước' },
  '知道': { pinyin: 'zhīdào', vi: 'biết' },
  '認識': { pinyin: 'rènshì', vi: 'quen biết, nhận biết' },
  '了解': { pinyin: 'liǎojiě', vi: 'hiểu rõ, tìm hiểu' },
  '明白': { pinyin: 'míngbái', vi: 'hiểu, rõ ràng' },
  '覺得': { pinyin: 'juéde', vi: 'cảm thấy, cho rằng' },
  '認為': { pinyin: 'rènwéi', vi: 'cho rằng, nhận định' },
  '以為': { pinyin: 'yǐwéi', vi: 'tưởng rằng (thường là tưởng nhầm)' },
  '想': { pinyin: 'xiǎng', vi: 'nghĩ, muốn, nhớ' },
  '想要': { pinyin: 'xiǎngyào', vi: 'muốn, mong muốn' },
  '喜歡': { pinyin: 'xǐhuān', vi: 'thích' },
  '希望': { pinyin: 'xīwàng', vi: 'hy vọng' },
  '應該': { pinyin: 'yīnggāi', vi: 'nên, hẳn là' },
  '必須': { pinyin: 'bìxū', vi: 'phải, bắt buộc phải' },
  '需要': { pinyin: 'xūyào', vi: 'cần, nhu cầu' },
  '可以': { pinyin: 'kěyǐ', vi: 'có thể, được' },
  '願意': { pinyin: 'yuànyì', vi: 'sẵn lòng, bằng lòng' },
  '打算': { pinyin: 'dǎsuàn', vi: 'dự định' },
  '決定': { pinyin: 'juédìng', vi: 'quyết định' },
  '準備': { pinyin: 'zhǔnbèi', vi: 'chuẩn bị' },
  '開始': { pinyin: 'kāishǐ', vi: 'bắt đầu' },
  '結束': { pinyin: 'jiéshù', vi: 'kết thúc' },
  '繼續': { pinyin: 'jìxù', vi: 'tiếp tục' },
  '參加': { pinyin: 'cānjiā', vi: 'tham gia' },
  '幫忙': { pinyin: 'bāngmáng', vi: 'giúp đỡ' },
  '幫助': { pinyin: 'bāngzhù', vi: 'giúp đỡ, sự hỗ trợ' },
  '照顧': { pinyin: 'zhàogù', vi: 'chăm sóc' },
  '擔心': { pinyin: 'dānxīn', vi: 'lo lắng' },
  '關心': { pinyin: 'guānxīn', vi: 'quan tâm' },
  '注意': { pinyin: 'zhùyì', vi: 'chú ý' },
  '忘記': { pinyin: 'wàngjì', vi: 'quên' },
  '記得': { pinyin: 'jìde', vi: 'nhớ' },
  '介紹': { pinyin: 'jièshào', vi: 'giới thiệu' },
  '解釋': { pinyin: 'jiěshì', vi: 'giải thích' },
  '討論': { pinyin: 'tǎolùn', vi: 'thảo luận' },
  '建議': { pinyin: 'jiànyì', vi: 'gợi ý, đề xuất' },
  '選擇': { pinyin: 'xuǎnzé', vi: 'lựa chọn' },
  '解決': { pinyin: 'jiějué', vi: 'giải quyết' },
  '影響': { pinyin: 'yǐngxiǎng', vi: 'ảnh hưởng' },
  '改變': { pinyin: 'gǎibiàn', vi: 'thay đổi' },
  '習慣': { pinyin: 'xíguàn', vi: 'thói quen, quen với' },
  '適應': { pinyin: 'shìyìng', vi: 'thích nghi' },
  '發現': { pinyin: 'fāxiàn', vi: 'phát hiện' },
  '發生': { pinyin: 'fāshēng', vi: 'xảy ra' },
  '保護': { pinyin: 'bǎohù', vi: 'bảo vệ' },
  '保存': { pinyin: 'bǎocún', vi: 'lưu giữ, bảo tồn' },
  '檢查': { pinyin: 'jiǎnchá', vi: 'kiểm tra' },
  '申請': { pinyin: 'shēnqǐng', vi: 'nộp đơn xin, đăng ký' },
  '註冊': { pinyin: 'zhùcè', vi: 'đăng ký, nhập học' },
  '畢業': { pinyin: 'bìyè', vi: 'tốt nghiệp' },
  '打工': { pinyin: 'dǎgōng', vi: 'làm thêm' },
  '加班': { pinyin: 'jiābān', vi: 'tăng ca' },
  '請假': { pinyin: 'qǐngjià', vi: 'xin nghỉ phép' },
  '搬家': { pinyin: 'bānjiā', vi: 'chuyển nhà' },
  '租房子': { pinyin: 'zū fángzi', vi: 'thuê nhà' },
  '逛街': { pinyin: 'guàngjiē', vi: 'đi dạo phố, mua sắm' },
  '散步': { pinyin: 'sànbù', vi: 'đi dạo' },
  '運動': { pinyin: 'yùndòng', vi: 'thể dục, vận động' },
  '旅行': { pinyin: 'lǚxíng', vi: 'du lịch' },
  '拍照': { pinyin: 'pāizhào', vi: 'chụp ảnh' },
  '上網': { pinyin: 'shàngwǎng', vi: 'lên mạng' },

  // Tính từ thường gặp
  '好': { pinyin: 'hǎo', vi: 'tốt, ngon, khỏe' },
  '高興': { pinyin: 'gāoxìng', vi: 'vui mừng' },
  '開心': { pinyin: 'kāixīn', vi: 'vui vẻ' },
  '難過': { pinyin: 'nánguò', vi: 'buồn bã' },
  '生氣': { pinyin: 'shēngqì', vi: 'tức giận' },
  '緊張': { pinyin: 'jǐnzhāng', vi: 'căng thẳng, hồi hộp' },
  '舒服': { pinyin: 'shūfú', vi: 'thoải mái, dễ chịu' },
  '方便': { pinyin: 'fāngbiàn', vi: 'tiện lợi' },
  '熱鬧': { pinyin: 'rènào', vi: 'náo nhiệt, đông vui' },
  '安靜': { pinyin: 'ānjìng', vi: 'yên tĩnh' },
  '清楚': { pinyin: 'qīngchǔ', vi: 'rõ ràng' },
  '簡單': { pinyin: 'jiǎndān', vi: 'đơn giản' },
  '複雜': { pinyin: 'fùzá', vi: 'phức tạp' },
  '容易': { pinyin: 'róngyì', vi: 'dễ dàng' },
  '困難': { pinyin: 'kùnnán', vi: 'khó khăn' },
  '重要': { pinyin: 'zhòngyào', vi: 'quan trọng' },
  '有趣': { pinyin: 'yǒuqù', vi: 'thú vị' },
  '無聊': { pinyin: 'wúliáo', vi: 'nhàm chán' },
  '厲害': { pinyin: 'lìhài', vi: 'giỏi, lợi hại, nghiêm trọng' },
  '認真': { pinyin: 'rènzhēn', vi: 'chăm chỉ, nghiêm túc' },
  '聰明': { pinyin: 'cōngmíng', vi: 'thông minh' },
  '熱情': { pinyin: 'rèqíng', vi: 'nhiệt tình' },
  '親切': { pinyin: 'qīnqiè', vi: 'thân thiện, niềm nở' },
  '漂亮': { pinyin: 'piàoliàng', vi: 'xinh đẹp' },
  '乾淨': { pinyin: 'gānjìng', vi: 'sạch sẽ' },
  '健康': { pinyin: 'jiànkāng', vi: 'khỏe mạnh, sức khỏe' },
  '安全': { pinyin: 'ānquán', vi: 'an toàn' },
  '危險': { pinyin: 'wēixiǎn', vi: 'nguy hiểm' },
  '便宜': { pinyin: 'piányí', vi: 'rẻ' },
  '貴': { pinyin: 'guì', vi: 'đắt' },
  '新鮮': { pinyin: 'xīnxiān', vi: 'tươi mới' },
  '好吃': { pinyin: 'hǎochī', vi: 'ngon (đồ ăn)' },
  '好喝': { pinyin: 'hǎohē', vi: 'ngon (đồ uống)' },

  // Từ vựng đời sống & bản địa Đài Loan (臺灣華語)
  '台灣': { pinyin: 'Táiwān', vi: 'Đài Loan' },
  '臺灣': { pinyin: 'Táiwān', vi: 'Đài Loan' },
  '台北': { pinyin: 'Táiběi', vi: 'Đài Bắc' },
  '臺北': { pinyin: 'Táiběi', vi: 'Đài Bắc' },
  '捷運': { pinyin: 'jiéyùn', vi: 'tàu điện ngầm MRT (Đài Loan)', note: 'Đại lục gọi là 地鐵' },
  '高鐵': { pinyin: 'gāotiě', vi: 'tàu cao tốc' },
  '公車': { pinyin: 'gōngchē', vi: 'xe buýt (Đài Loan)' },
  '計程車': { pinyin: 'jìchéngchē', vi: 'xe taxi (Đài Loan)', note: 'Đại lục gọi là 出租車' },
  '機車': { pinyin: 'jīchē', vi: 'xe máy (Đài Loan)' },
  '腳踏車': { pinyin: 'jiǎotàchē', vi: 'xe đạp (Đài Loan)' },
  '悠遊卡': { pinyin: 'Yōuyóukǎ', vi: 'thẻ EasyCard (thẻ đi MRT/xe buýt & thanh toán tại Đài Loan)' },
  '便利商店': { pinyin: 'biànlì shāngdiàn', vi: 'cửa hàng tiện lợi (7-Eleven, FamilyMart...)' },
  '超商': { pinyin: 'chāoshāng', vi: 'cửa hàng tiện lợi (viết tắt phổ biến ở Đài Loan)' },
  '夜市': { pinyin: 'yèshì', vi: 'chợ đêm' },
  '便當': { pinyin: 'biàndāng', vi: 'cơm hộp' },
  '珍珠奶茶': { pinyin: 'zhēnzhū nǎichá', vi: 'trà sữa trân châu' },
  '鳳梨': { pinyin: 'fènglí', vi: 'quả dứa / thơm (Đài Loan)' },
  '番茄': { pinyin: 'fānqié', vi: 'cà chua' },
  '垃圾': { pinyin: 'lèsè', vi: 'rác (Đài Loan đọc lèsè)' },
  '網路': { pinyin: 'wǎnglù', vi: 'mạng internet (Đài Loan)' },
  '軟體': { pinyin: 'ruǎntǐ', vi: 'phần mềm (Đài Loan)' },
  '手機': { pinyin: 'shǒujī', vi: 'điện thoại di động' },
  '電腦': { pinyin: 'diànnǎo', vi: 'máy tính' },
  '圖書館': { pinyin: 'túshūguǎn', vi: 'thư viện' },
  '宿舍': { pinyin: 'sùshè', vi: 'ký túc xá' },
  '餐廳': { pinyin: 'cāntīng', vi: 'nhà hàng, quán ăn' },
  '咖啡': { pinyin: 'kāfēi', vi: 'cà phê' },
  '學校': { pinyin: 'xuéxiào', vi: 'trường học' },
  '大學': { pinyin: 'dàxué', vi: 'đại học' },
  '老師': { pinyin: 'lǎoshī', vi: 'giáo viên, thầy/cô giáo' },
  '學生': { pinyin: 'xuéshēng', vi: 'học sinh, sinh viên' },
  '同學': { pinyin: 'tóngxué', vi: 'bạn học' },
  '朋友': { pinyin: 'péngyǒu', vi: 'bạn bè' },
  '家人': { pinyin: 'jiārén', vi: 'người nhà, gia đình' },
  '課文': { pinyin: 'kèwén', vi: 'bài khóa' },
  '生詞': { pinyin: 'shēngcí', vi: 'từ mới' },
  '語法': { pinyin: 'yǔfǎ', vi: 'ngữ pháp' },
  '作業': { pinyin: 'zuòyè', vi: 'bài tập về nhà' },
  '考試': { pinyin: 'kǎoshì', vi: 'thi cử, bài kiểm tra' },
  '成績': { pinyin: 'chéngjī', vi: 'thành tích, điểm số' },
  '獎學金': { pinyin: 'jiǎngxuéjīn', vi: 'học bổng' },
  '學分': { pinyin: 'xuéfēn', vi: 'tín chỉ' },
  '文化': { pinyin: 'wénhuà', vi: 'văn hóa' },
  '經濟': { pinyin: 'jīngjì', vi: 'kinh tế' },
  '環境': { pinyin: 'huánjìng', vi: 'môi trường' },
  '問題': { pinyin: 'wèntí', vi: 'vấn đề, câu hỏi' },
  '機會': { pinyin: 'jīhuì', vi: 'cơ hội' },
  '經驗': { pinyin: 'jīngyàn', vi: 'kinh nghiệm' },
  '時間': { pinyin: 'shíjiān', vi: 'thời gian' },
  '地方': { pinyin: 'dìfāng', vi: 'nơi chốn, địa điểm' },
  '天氣': { pinyin: 'tiānqì', vi: 'thời tiết' },
  '交通': { pinyin: 'jiāotōng', vi: 'giao thông' },
  '公司': { pinyin: 'gōngsī', vi: 'công ty' },
  '工作': { pinyin: 'gōngzuò', vi: 'công việc, làm việc' },
  '醫院': { pinyin: 'yīyuàn', vi: 'bệnh viện' },
  '銀行': { pinyin: 'yínháng', vi: 'ngân hàng' },
  '郵局': { pinyin: 'yóujú', vi: 'bưu điện' },
  '博物館': { pinyin: 'bówùguǎn', vi: 'bảo tàng' },
  '公園': { pinyin: 'gōngyuán', vi: 'công viên' },
};

const CJK_REGEX = /[\u3400-\u9FFF\uF900-\uFAFF]/;
const SENTENCE_BREAK = /[。！？!?\n；;]/;

export function hasChineseChar(text: string): boolean {
  return CJK_REGEX.test(text);
}

/**
 * Extract the clicked Traditional Chinese word (via Intl.Segmenter zh-TW)
 * and the surrounding full sentence from a text node + character offset.
 */
export function extractWordAndSentence(fullText: string, rawOffset: number): { word: string; sentence: string } | null {
  if (!fullText || !hasChineseChar(fullText)) return null;
  const offset = Math.max(0, Math.min(fullText.length - 1, rawOffset));

  // Find surrounding sentence bounds
  let sStart = offset;
  while (sStart > 0 && !SENTENCE_BREAK.test(fullText[sStart - 1])) sStart--;
  let sEnd = offset + 1;
  while (sEnd < fullText.length && !SENTENCE_BREAK.test(fullText[sEnd])) sEnd++;
  const sentence = fullText.slice(sStart, sEnd).trim().slice(0, 180);

  // Extract clicked word using Intl.Segmenter('zh-TW') when available
  const localOffset = Math.max(0, Math.min(sentence.length - 1, offset - sStart));
  let word = '';

  const AnyIntl = Intl as unknown as {
    Segmenter?: new (
      locale: string,
      opts: { granularity: 'word' | 'grapheme' }
    ) => { segment: (input: string) => Iterable<{ segment: string; index: number; isWordLike?: boolean }> };
  };

  if (typeof AnyIntl?.Segmenter === 'function') {
    try {
      const seg = new AnyIntl.Segmenter('zh-TW', { granularity: 'word' });
      for (const part of seg.segment(sentence)) {
        if (localOffset >= part.index && localOffset < part.index + part.segment.length) {
          if (hasChineseChar(part.segment)) {
            word = part.segment.trim();
          }
          break;
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Greedy longest-match fallback against offline dictionary if Segmenter missed
  if (!word) {
    for (let len = 4; len >= 1; len--) {
      for (let start = Math.max(0, localOffset - len + 1); start <= localOffset; start++) {
        const cand = sentence.slice(start, start + len);
        if (cand.length === len && ZH_VI_DICT[cand]) {
          word = cand;
          break;
        }
      }
      if (word) break;
    }
  }

  if (!word) {
    // Grab contiguous Chinese char at offset (or nearest Chinese char in sentence)
    const ch = sentence[localOffset];
    if (ch && hasChineseChar(ch)) {
      word = ch;
    } else {
      const m = sentence.match(/[\u3400-\u9FFF]{1,4}/);
      word = m ? m[0] : '';
    }
  }

  if (!word) return null;
  return { word, sentence };
}

export interface OfflineLookupResult {
  exact: DictEntry | null;
  breakdown: DictEntry[];
}

export function lookupOfflineDict(input: string): OfflineLookupResult {
  const clean = input.trim();
  if (!clean) return { exact: null, breakdown: [] };

  const exactHit = ZH_VI_DICT[clean];
  const exact: DictEntry | null = exactHit ? { zh: clean, ...exactHit } : null;

  // Greedy longest-match breakdown for compound words / sentences
  const breakdown: DictEntry[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < clean.length) {
    if (!hasChineseChar(clean[i])) {
      i++;
      continue;
    }
    let matched: DictEntry | null = null;
    for (let len = Math.min(4, clean.length - i); len >= 1; len--) {
      const sub = clean.slice(i, i + len);
      if (ZH_VI_DICT[sub]) {
        matched = { zh: sub, ...ZH_VI_DICT[sub] };
        i += len;
        break;
      }
    }
    if (matched) {
      if (!seen.has(matched.zh)) {
        seen.add(matched.zh);
        breakdown.push(matched);
      }
    } else {
      i++;
    }
  }

  return { exact, breakdown };
}

const freeTranslateCache = new Map<string, string>();

/**
 * Free, zero-API-key fallback translation via MyMemory public endpoint (zh-TW -> vi).
 */
export async function translateFreeOnline(text: string): Promise<string | null> {
  const clean = text.trim().slice(0, 250);
  if (!clean) return null;
  const cached = freeTranslateCache.get(clean);
  if (cached) return cached;

  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=zh-TW|vi`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const translated = String(data?.responseData?.translatedText || '').trim();
    if (!translated || translated.toUpperCase().includes('MYMEMORY WARNING')) {
      return null;
    }
    freeTranslateCache.set(clean, translated);
    return translated;
  } catch {
    return null;
  }
}

const pinyinCache = new Map<string, string>();

async function fetchMoedictPinyin(term: string): Promise<string | null> {
  const clean = term.trim();
  if (!clean) return null;
  const cached = pinyinCache.get(clean);
  if (cached) return cached;

  try {
    const res = await fetch(`https://www.moedict.tw/uni/${encodeURIComponent(clean)}`);
    if (!res.ok) return null;
    const data = await res.json();
    const raw: string = String(data?.heteronyms?.[0]?.pinyin || '').trim();
    if (!raw) return null;
    // Strip optional labels like (語音) / (讀音)
    const cleaned = raw.replace(/\([^)]*\)|（[^）]*）/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned) {
      pinyinCache.set(clean, cleaned);
      return cleaned;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Look up official Taiwanese Mandarin Pinyin for any Traditional Chinese word or sentence
 * (offline dictionary first -> Moedict word API -> per-character Moedict fallback).
 */
export async function lookupTaiwanPinyin(text: string): Promise<string | null> {
  const clean = text.trim().slice(0, 80);
  if (!clean || !hasChineseChar(clean)) return null;

  if (ZH_VI_DICT[clean]?.pinyin) return ZH_VI_DICT[clean].pinyin;
  const cached = pinyinCache.get(clean);
  if (cached) return cached;

  // 1. Try whole-word lookup first (most accurate for multi-pronunciation words like 教材, 垃圾, 便宜)
  if (clean.length <= 8) {
    const whole = await fetchMoedictPinyin(clean);
    if (whole) return whole;
  }

  // 2. Fallback: look up each unique Chinese character (up to 30 chars)
  const chars = Array.from(clean).filter((ch) => hasChineseChar(ch)).slice(0, 30);
  if (!chars.length) return null;
  const uniqueChars = Array.from(new Set(chars));
  await Promise.all(
    uniqueChars.map(async (ch) => {
      if (ZH_VI_DICT[ch]?.pinyin) {
        pinyinCache.set(ch, ZH_VI_DICT[ch].pinyin.split('/')[0].trim());
        return;
      }
      if (!pinyinCache.has(ch)) {
        await fetchMoedictPinyin(ch);
      }
    })
  );

  const parts = chars.map((ch) => pinyinCache.get(ch) || '').filter(Boolean);
  if (!parts.length) return null;
  const joined = parts.join(' ');
  pinyinCache.set(clean, joined);
  return joined;
}
