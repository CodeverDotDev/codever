const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const copyableFields = require('./copyable-field.schema');

const noteSchema = new Schema(
  {
    shareableId: { type: String, select: false },
    title: { type: String, required: true },
    type: { type: String, required: true, default: 'note' },
    content: String,
    // 'markdown' (default) or 'notebook' — determines how content is rendered
    contentType: { type: String, default: 'markdown' },
    // Raw .ipynb JSON stored here for notebook notes; not included in the text search index
    notebookContent: { type: String, select: true },
    // Name of the .md/.ipynb file the note was uploaded from; used for downloads
    sourceFileName: String,
    reference: String,
    copyableFields,
    initiator: {type:String, select: false},
    origin: {
      location:  String, // URL (web) or file path (IDE extension)
      file:      String,
      project:   String,
      workspace: String,
    },
    tags: [String],
    public: Boolean,
    userId: { type: String, ref: 'User' },
    __v: { type: Number, select: false },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Note', noteSchema);
