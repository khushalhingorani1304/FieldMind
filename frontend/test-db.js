const { Client } = require('pg');
const client = new Client({
  connectionString: 'postgresql://fieldmind:fieldmind@127.0.0.1:5432/fieldmind'
});

client.connect()
  .then(() => {
    console.log('Connected directly via pg!');
    process.exit(0);
  })
  .catch(err => {
    console.error('Connection error:', err.message);
    process.exit(1);
  });
