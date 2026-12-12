import hashlib

from flask import Flask, jsonify, request
from werkzeug.utils import secure_filename

app = Flask(__name__)
app.config.update(MAX_CONTENT_LENGTH=51 * 1024 * 1024, MAX_FORM_PARTS=2)


@app.get('/health')
def health():
    return jsonify(status='ok')


@app.post('/hash')
def compute_hash():
    file = request.files.get('file')
    if not file or not file.filename:
        return jsonify(error='A file is required.'), 400

    digest = hashlib.sha256()
    size = 0
    for chunk in iter(lambda: file.stream.read(64 * 1024), b''):
        digest.update(chunk)
        size += len(chunk)

    return jsonify(filename=secure_filename(file.filename), sha256=digest.hexdigest(), size_bytes=size)


@app.post('/hash-string')
def hash_string():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get('text'), str):
        return jsonify(error='A text string is required.'), 400
    try:
        encoded = data['text'].encode('utf-8')
    except UnicodeError:
        return jsonify(error='Use valid Unicode text.'), 400
    return jsonify(sha256=hashlib.sha256(encoded).hexdigest())


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5001, debug=False)
