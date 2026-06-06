const prisma = require('./prisma');

const initialRules = [
  { originalWord: "楞伽", phoneticWord: "棱茄" },
  { originalWord: "伽", phoneticWord: "茄" },
  { originalWord: "般若", phoneticWord: "波惹" },
  { originalWord: "南無", phoneticWord: "拿摩" },
  { originalWord: "阿彌陀", phoneticWord: "ㄜ彌陀" },
  { originalWord: "舍利", phoneticWord: "設利" },
  { originalWord: "波羅蜜", phoneticWord: "波羅密" },
  { originalWord: "幢", phoneticWord: "床" },
  { originalWord: "剎", phoneticWord: "差" },
  { originalWord: "供養", phoneticWord: "共養" },
  { originalWord: "重重", phoneticWord: "蟲重" },
  { originalWord: "解脫", phoneticWord: "解托" },
  { originalWord: "梵", phoneticWord: "飯" },
  { originalWord: "毗盧遮那", phoneticWord: "皮盧遮那" },
  { originalWord: "如來藏", phoneticWord: "如來葬" },
  { originalWord: "妄盡還源觀", phoneticWord: "妄盡環源觀" },
  { originalWord: "法藏", phoneticWord: "法葬" },
  { originalWord: "了妄即真", phoneticWord: "钌妄即真" },
  { originalWord: "行四德", phoneticWord: "行四锝" },
  { originalWord: "阿彌陀佛", phoneticWord: "錒彌陀佛" },
  { originalWord: "了脫", phoneticWord: "釕脫" },
  { originalWord: "執著", phoneticWord: "執斲" },
  { originalWord: "達磨四行觀", phoneticWord: "達磨四型觀" },
  { originalWord: "四行觀", phoneticWord: "四型觀" }
];

async function main() {
  console.log('正在匯入專業發音規則...');
  for (const rule of initialRules) {
    await prisma.pronunciationDictionary.upsert({
      where: { originalWord: rule.originalWord },
      update: { phoneticWord: rule.phoneticWord },
      create: { 
        originalWord: rule.originalWord, 
        phoneticWord: rule.phoneticWord,
        category: "佛學/專業"
      }
    });
  }
  console.log(`成功匯入 ${initialRules.length} 條規則！`);
}

main()
  .catch(e => console.error(e))
  .finally(async () => await prisma.$disconnect());
