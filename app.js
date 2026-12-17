const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const Database = require('better-sqlite3');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const db = new Database('database.db');

app.use(express.json());
app.use(express.static('public'));

// 1. მომხმარებლების ცხრილი
db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL
  )
`);

// 2. შეტყობინებების ცხრილი
db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender TEXT NOT NULL,
    receiver TEXT NOT NULL,
    text TEXT NOT NULL,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

// რეგისტრაცია
app.post('/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ message: 'შეავსეთ ყველა ველი!' });

  try {
    db.prepare('INSERT INTO accounts (username, password) VALUES (?, ?)').run(username, password);
    res.json({ message: 'რეგისტრაცია წარმატებულია!' });
  } catch (err) {
    res.status(400).json({ message: 'ეს სახელი უკვე დაკავებულია!' });
  }
});

// შესვლა
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare('SELECT * FROM accounts WHERE username = ?').get(username);

  if (!user || user.password !== password) {
    return res.status(400).json({ message: 'არასწორი სახელი ან პაროლი!' });
  }
  res.json({ message: 'წარმატებით შეხვედით!', username: user.username });
});

// ყველა დარეგისტრირებული მომხმარებლის სია
app.get('/users', (req, res) => {
  const users = db.prepare('SELECT username FROM accounts').all();
  res.json(users);
});

// ორ მომხმარებელს შორის მიმოწერის ისტორია
app.get('/messages/:user1/:user2', (req, res) => {
  const { user1, user2 } = req.params;
  const msgs = db.prepare(`
    SELECT * FROM messages 
    WHERE (sender = ? AND receiver = ?) OR (sender = ? AND receiver = ?)
    ORDER BY id ASC
  `).all(user1, user2, user2, user1);
  res.json(msgs);
});

// რეალური დროის (Live) მიწერ-მოწერა
const onlineUsers = {}; // ინახავს ვინ რომელ სოკეტზეა

io.on('connection', (socket) => {
  socket.on('register_socket', (username) => {
    onlineUsers[username] = socket.id;
  });

  socket.on('private_message', ({ sender, receiver, text }) => {
    // ვინახავთ მესიჯს ბაზაში
    db.prepare('INSERT INTO messages (sender, receiver, text) VALUES (?, ?, ?)').run(sender, receiver, text);

    const msgData = { sender, receiver, text };

    // ვუგზავნით მიმღებს (თუ ონლაინშია)
    const receiverSocketId = onlineUsers[receiver];
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('receive_message', msgData);
    }
    // ვუბრუნებთ გამგზავნსაც, რომ ეკრანზე გამოჩნდეს
    socket.emit('receive_message', msgData);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`სერვერი გაშვებულია პორტზე: ${PORT}`);
});
