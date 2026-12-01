const app = require('./app');
if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  console.error('Faltan JWT_SECRET o DATABASE_URL');
  process.exit(1);
}
const port = process.env.PORT || 3000;
app.listen(port, () => console.log(JSON.stringify({ msg: 'LabLoan escuchando', port })));
