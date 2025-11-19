server/index.js
app.get('/api/doc/:docId', async (req, res) => {
try {
const doc = await Doc.findOne({ docId: req.params.docId });
res.json(doc || null);
} catch (err) { res.status(500).json({ error: err.message }); }
});


// Explicit save endpoint
app.put('/api/doc/:docId', async (req, res) => {
try {
const { docId } = req.params;
const { content } = req.body;
if (typeof content !== 'string') return res.status(400).json({ error: 'content must be a string' });
const doc = await Doc.findOneAndUpdate(
{ docId },
{ content, updatedAt: new Date() },
{ new: true, upsert: true, setDefaultsOnInsert: true }
);
res.json(doc);
} catch (err) { res.status(500).json({ error: err.message }); }
});


// Socket.IO
io.on('connection', (socket) => {
console.log('Socket connected', socket.id);


socket.on('joinDoc', async ({ docId, username }) => {
socket.join(docId);
socket.data.username = username || 'Anonymous';


let doc = await Doc.findOne({ docId });
if (!doc) doc = await Doc.create({ docId, content: '' });


socket.emit('loadDoc', { content: doc.content });


// broadcast presence to others
socket.to(docId).emit('userJoined', { socketId: socket.id, username: socket.data.username });
});


socket.on('contentChange', async ({ docId, content }) => {
// relay to others
socket.to(docId).emit('remoteChange', { content });
// naive persistence (debounced on client recommended)
await Doc.findOneAndUpdate({ docId }, { content, updatedAt: new Date() });
});


socket.on('cursorChange', ({ docId, cursor, selection }) => {
socket.to(docId).emit('cursorUpdate', { socketId: socket.id, username: socket.data.username, cursor, selection });
});


socket.on('disconnect', () => {
console.log('Socket disconnected', socket.id);
});
});


const PORT = process.env.PORT || 4000;
server.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));