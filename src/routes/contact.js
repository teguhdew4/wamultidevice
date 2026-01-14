const express = require('express');
const multer = require('multer');
const xlsx = require('xlsx');
const { parse } = require('csv-parse/sync');
const Contact = require('../models/Contact');
const Group = require('../models/Group');
const logger = require('../utils/logger');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            'text/csv',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ];
        if (allowedTypes.includes(file.mimetype) ||
            file.originalname.endsWith('.csv') ||
            file.originalname.endsWith('.xlsx') ||
            file.originalname.endsWith('.xls')) {
            cb(null, true);
        } else {
            cb(new Error('Only CSV and Excel files are allowed'));
        }
    }
});

// ============================================
// CONTACT ROUTES
// ============================================

/**
 * Get all contacts with pagination and search
 * GET /api/contacts
 */
router.get('/', async (req, res) => {
    try {
        const {
            page = 1,
            limit = 50,
            search = '',
            group = '',
            sortBy = 'name',
            sortOrder = 'asc'
        } = req.query;

        const query = { isActive: true };

        // Text search
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { phone: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
                { company: { $regex: search, $options: 'i' } }
            ];
        }

        // Filter by group
        if (group) {
            query.groups = group;
        }

        const sort = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };
        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [contacts, total] = await Promise.all([
            Contact.find(query)
                .populate('groups', 'name color icon')
                .sort(sort)
                .skip(skip)
                .limit(parseInt(limit)),
            Contact.countDocuments(query)
        ]);

        res.json({
            success: true,
            contacts,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / parseInt(limit))
            }
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get contacts');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Get single contact
 * GET /api/contacts/:id
 */
router.get('/:id', async (req, res) => {
    try {
        const contact = await Contact.findById(req.params.id)
            .populate('groups', 'name color icon');

        if (!contact) {
            return res.status(404).json({ success: false, message: 'Contact not found' });
        }

        res.json({ success: true, contact });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get contact');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Create new contact
 * POST /api/contacts
 */
router.post('/', async (req, res) => {
    try {
        const { name, phone, email, company, notes, groups, tags } = req.body;

        if (!name || !phone) {
            return res.status(400).json({
                success: false,
                message: 'Name and phone are required'
            });
        }

        const contact = new Contact({
            name,
            phone,
            email,
            company,
            notes,
            groups: groups || [],
            tags: tags || []
        });

        await contact.save();
        await contact.populate('groups', 'name color icon');

        logger.info({ contactId: contact._id }, 'Contact created');

        res.status(201).json({
            success: true,
            message: 'Contact created',
            contact
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: 'Phone number already exists'
            });
        }
        logger.error({ error: error.message }, 'Failed to create contact');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update contact
 * PUT /api/contacts/:id
 */
router.put('/:id', async (req, res) => {
    try {
        const { name, phone, email, company, notes, groups, tags, isActive } = req.body;

        const contact = await Contact.findByIdAndUpdate(
            req.params.id,
            {
                name,
                phone,
                email,
                company,
                notes,
                groups,
                tags,
                isActive
            },
            { new: true, runValidators: true }
        ).populate('groups', 'name color icon');

        if (!contact) {
            return res.status(404).json({ success: false, message: 'Contact not found' });
        }

        logger.info({ contactId: contact._id }, 'Contact updated');

        res.json({
            success: true,
            message: 'Contact updated',
            contact
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: 'Phone number already exists'
            });
        }
        logger.error({ error: error.message }, 'Failed to update contact');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Delete contact (soft delete)
 * DELETE /api/contacts/:id
 */
router.delete('/:id', async (req, res) => {
    try {
        const contact = await Contact.findByIdAndUpdate(
            req.params.id,
            { isActive: false },
            { new: true }
        );

        if (!contact) {
            return res.status(404).json({ success: false, message: 'Contact not found' });
        }

        logger.info({ contactId: contact._id }, 'Contact deleted (soft)');

        res.json({
            success: true,
            message: 'Contact deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to delete contact');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Permanently delete contact
 * DELETE /api/contacts/:id/permanent
 */
router.delete('/:id/permanent', async (req, res) => {
    try {
        const contact = await Contact.findByIdAndDelete(req.params.id);

        if (!contact) {
            return res.status(404).json({ success: false, message: 'Contact not found' });
        }

        logger.info({ contactId: req.params.id }, 'Contact permanently deleted');

        res.json({
            success: true,
            message: 'Contact permanently deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to permanently delete contact');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Import contacts from CSV/Excel
 * POST /api/contacts/import
 */
router.post('/import', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No file uploaded'
            });
        }

        let data = [];
        const filename = req.file.originalname.toLowerCase();

        if (filename.endsWith('.csv')) {
            // Parse CSV
            const csvContent = req.file.buffer.toString('utf-8');
            data = parse(csvContent, {
                columns: true,
                skip_empty_lines: true,
                trim: true
            });
        } else {
            // Parse Excel
            const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
            const sheetName = workbook.SheetNames[0];
            const sheet = workbook.Sheets[sheetName];
            data = xlsx.utils.sheet_to_json(sheet);
        }

        if (data.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'File is empty or has no valid data'
            });
        }

        // Get group if specified
        const groupId = req.body.groupId;

        // Process contacts
        const results = {
            total: data.length,
            created: 0,
            updated: 0,
            failed: 0,
            errors: []
        };

        for (const row of data) {
            try {
                // Map common column names
                const name = row.name || row.Name || row.nama || row.Nama || row.contact || row.Contact;
                const phone = row.phone || row.Phone || row.telepon || row.Telepon || row.hp || row.HP || row.nomor || row.Nomor || row.number || row.Number;
                const email = row.email || row.Email || row.mail || row.Mail;
                const company = row.company || row.Company || row.perusahaan || row.Perusahaan;
                const notes = row.notes || row.Notes || row.catatan || row.Catatan;

                if (!name || !phone) {
                    results.failed++;
                    results.errors.push(`Row missing name or phone: ${JSON.stringify(row)}`);
                    continue;
                }

                // Check if contact exists by phone
                const existingContact = await Contact.findOne({
                    phone: phone.toString().replace(/\D/g, '')
                });

                if (existingContact) {
                    // Update existing contact
                    existingContact.name = name;
                    if (email) existingContact.email = email;
                    if (company) existingContact.company = company;
                    if (notes) existingContact.notes = notes;
                    if (groupId && !existingContact.groups.includes(groupId)) {
                        existingContact.groups.push(groupId);
                    }
                    await existingContact.save();
                    results.updated++;
                } else {
                    // Create new contact
                    const contact = new Contact({
                        name,
                        phone: phone.toString(),
                        email,
                        company,
                        notes,
                        groups: groupId ? [groupId] : []
                    });
                    await contact.save();
                    results.created++;
                }
            } catch (err) {
                results.failed++;
                results.errors.push(`Error processing row: ${err.message}`);
            }
        }

        logger.info({ results }, 'Contact import completed');

        res.json({
            success: true,
            message: `Import completed: ${results.created} created, ${results.updated} updated, ${results.failed} failed`,
            results
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to import contacts');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Export contacts to CSV
 * GET /api/contacts/export
 */
router.get('/export/csv', async (req, res) => {
    try {
        const { group } = req.query;
        const query = { isActive: true };

        if (group) {
            query.groups = group;
        }

        const contacts = await Contact.find(query)
            .populate('groups', 'name')
            .sort({ name: 1 });

        // Create CSV content
        const headers = ['Name', 'Phone', 'Email', 'Company', 'Notes', 'Groups', 'Tags'];
        const rows = contacts.map(c => [
            c.name,
            c.phone,
            c.email || '',
            c.company || '',
            c.notes || '',
            c.groups.map(g => g.name).join('; '),
            c.tags.join('; ')
        ]);

        const csvContent = [
            headers.join(','),
            ...rows.map(row => row.map(cell => `"${(cell || '').replace(/"/g, '""')}"`).join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=contacts.csv');
        res.send(csvContent);
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to export contacts');
        res.status(500).json({ success: false, message: error.message });
    }
});

// ============================================
// GROUP ROUTES
// ============================================

/**
 * Get all groups
 * GET /api/groups
 */
router.get('/groups/list', async (req, res) => {
    try {
        const groups = await Group.find()
            .populate('memberCount')
            .sort({ name: 1 });

        res.json({ success: true, groups });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to get groups');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Create new group
 * POST /api/groups
 */
router.post('/groups', async (req, res) => {
    try {
        const { name, description, color, icon } = req.body;

        if (!name) {
            return res.status(400).json({
                success: false,
                message: 'Group name is required'
            });
        }

        const group = new Group({
            name,
            description,
            color: color || '#6366f1',
            icon: icon || '👥'
        });

        await group.save();

        logger.info({ groupId: group._id }, 'Group created');

        res.status(201).json({
            success: true,
            message: 'Group created',
            group
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: 'Group name already exists'
            });
        }
        logger.error({ error: error.message }, 'Failed to create group');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Update group
 * PUT /api/groups/:id
 */
router.put('/groups/:id', async (req, res) => {
    try {
        const { name, description, color, icon } = req.body;

        const group = await Group.findByIdAndUpdate(
            req.params.id,
            { name, description, color, icon },
            { new: true, runValidators: true }
        );

        if (!group) {
            return res.status(404).json({ success: false, message: 'Group not found' });
        }

        logger.info({ groupId: group._id }, 'Group updated');

        res.json({
            success: true,
            message: 'Group updated',
            group
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({
                success: false,
                message: 'Group name already exists'
            });
        }
        logger.error({ error: error.message }, 'Failed to update group');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Delete group
 * DELETE /api/groups/:id
 */
router.delete('/groups/:id', async (req, res) => {
    try {
        const group = await Group.findByIdAndDelete(req.params.id);

        if (!group) {
            return res.status(404).json({ success: false, message: 'Group not found' });
        }

        // Remove group from all contacts
        await Contact.updateMany(
            { groups: req.params.id },
            { $pull: { groups: req.params.id } }
        );

        logger.info({ groupId: req.params.id }, 'Group deleted');

        res.json({
            success: true,
            message: 'Group deleted'
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to delete group');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Add contacts to group
 * POST /api/groups/:id/contacts
 */
router.post('/groups/:id/contacts', async (req, res) => {
    try {
        const { contactIds } = req.body;

        if (!contactIds || !Array.isArray(contactIds)) {
            return res.status(400).json({
                success: false,
                message: 'contactIds array is required'
            });
        }

        const result = await Contact.updateMany(
            { _id: { $in: contactIds } },
            { $addToSet: { groups: req.params.id } }
        );

        logger.info({ groupId: req.params.id, count: result.modifiedCount }, 'Contacts added to group');

        res.json({
            success: true,
            message: `${result.modifiedCount} contacts added to group`
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to add contacts to group');
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * Remove contacts from group
 * DELETE /api/groups/:id/contacts
 */
router.delete('/groups/:id/contacts', async (req, res) => {
    try {
        const { contactIds } = req.body;

        if (!contactIds || !Array.isArray(contactIds)) {
            return res.status(400).json({
                success: false,
                message: 'contactIds array is required'
            });
        }

        const result = await Contact.updateMany(
            { _id: { $in: contactIds } },
            { $pull: { groups: req.params.id } }
        );

        logger.info({ groupId: req.params.id, count: result.modifiedCount }, 'Contacts removed from group');

        res.json({
            success: true,
            message: `${result.modifiedCount} contacts removed from group`
        });
    } catch (error) {
        logger.error({ error: error.message }, 'Failed to remove contacts from group');
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
