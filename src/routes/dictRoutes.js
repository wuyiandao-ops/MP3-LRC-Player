const express = require('express');
const router = express.Router();
const dictController = require('../controllers/dictController');

router.get('/', dictController.getAllEntries);
router.post('/', dictController.createEntry);
router.delete('/:id', dictController.deleteEntry);

module.exports = router;
