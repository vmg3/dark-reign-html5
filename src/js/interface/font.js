function FontDraw(font_name, size)
{
	var _table = {}, _cache_table = {};

	function constructor()
	{
		var widths = FontDraw.STATIC_WIDTHS && FontDraw.STATIC_WIDTHS[font_name];
		if (widths)
		{
			var cur_start = 0;
			for (var idx = 0; idx < widths.length; ++idx)
			{
				_table[32 + idx] = [cur_start, widths[idx]];
				cur_start += widths[idx] + 1;
			}
			return;
		}

		// Fallback for unknown font sheets when canvas readback is permitted
		var img = game.resources.get(font_name), cur_char = 32, cur_start = 0, pos = 0;
		var tmp_canvas = $('<canvas width="' + img.width + '" height="' + size + '"></canvas>');
		var tmp_ctx = tmp_canvas.get(0).getContext('2d');

		tmp_ctx.drawImage(img, 0, 0);
		var img_data = tmp_ctx.getImageData(0, 0, img.width, size);

		while (pos < img.width && cur_char < 127)
		{
			var offset = pos * 4;
			if (img_data.data[offset] == 255 && img_data.data[offset + 1] == 0 && img_data.data[offset + 2] == 255)
			{
				_table[cur_char] = [cur_start, pos - cur_start];
				cur_char++;
				cur_start = pos + 1;
			}
			pos++;
		}
	}

	this.getDataUrl = function(text, color)
	{
		// 2026-12-08 (z, Firefox RFP fix): under privacy.resistFingerprinting,
		// canvas.toDataURL() returns randomized noise. Render crisp retro SVG
		// instead so menu labels, buttons, and dialogs stay sharp.
		if (FontDraw.canvasReadbackBlocked())
		{
			var fill = (font_name === 'font-red') ? '#ff4422'
				: (font_name === 'font-white') ? '#e8e8e8'
				: (color === 'red') ? '#ff4433'
				: (color === 'green') ? '#66ff55'
				: '#ffb020';
			return FontDraw.makeSvgDataUrl(text, size, fill, null, this.getSize(text));
		}
		var key = this._checkCache(text, color || '');
		return _cache_table[key].canvas.toDataURL();
	};

	this.drawOnCanvas = function(text, ctx, x, y, color, align, align_width)
	{
		var key = this._checkCache(text, color);

		switch (align)
		{
			case 'center':
				x += parseInt((align_width - _cache_table[key].width) / 2);
				break;
			case 'right':
				x += (align_width - _cache_table[key].width);
				break;
			default:
				//No changes required for other types
				break;
		}

		ctx.drawImage(
			_cache_table[key].canvas, 0, 0, _cache_table[key].width, size,
			x, y, _cache_table[key].width, size
		);
	};

	this.getSize = function(text)
	{
		var summ = 0;
		for (var i = 0; i < text.length; ++i)
		{
			var g = _table[text.charCodeAt(i)] || _table[32];
			if (g) summ += g[1];
		}

		return summ;
	};

	this.prepareMultilineText = function(text, canvas_size)
	{
		var i, ascii, cur_size = 0, last_space = -1, space_size = 0;

		for (i = 0; i < text.length; ++i)
		{
			ascii = text.charCodeAt(i);
			if (ascii == 10) //\n
			{
				cur_size = 0;
				last_space = -1;
			}
			else if (ascii == 32) //space
			{
				last_space = i;
				cur_size += (_table[ascii] ? _table[ascii][1] : 4);
				space_size = cur_size;
			}
			else
			{
				var g = _table[ascii] || _table[32];
				cur_size += g ? g[1] : 6;
				if ((cur_size > canvas_size) && (last_space != -1))
				{
					text = text.replaceAt(last_space, '\n');
					cur_size -= space_size;
					last_space = -1;
				}
			}
		}

		return text;
	};

	this._checkCache = function(text, color)
	{
		var key = 'chached_text_' + text + color;

		if (typeof _cache_table[key] === 'undefined')
		{
			var twidth = Math.max(1, this.getSize(text)), canvas = $('<canvas width="' + twidth + '" height="' + size + '"></canvas>');
			this._bufferDraw(canvas, text, color);
			_cache_table[key] = {
				width: twidth,
				canvas: canvas.get(0)
			};
		}

		return key;
	};

	this._bufferDraw = function(canvas, text, color)
	{
		var current_position = 0, ascii, letter, line = 0,
			color_offset = this._getColorOffset(color),
			font = game.resources.get(font_name),
			ctx = canvas.get(0).getContext('2d');

		for (var i = 0; i < text.length; ++i)
		{
			ascii = text.charCodeAt(i);
			if (ascii == 10)
			{
				line += size;
				current_position = 0;
				continue;
			}
			letter = _table[ascii] || _table[32];
			if (!letter) continue;
			ctx.drawImage(
				font, letter[0], color_offset, letter[1], size,
				current_position, line, letter[1], size
			);
			current_position += letter[1];
		}

		return current_position;
	};

	this._getColorOffset = function(color)
	{
		switch (color)
		{
			case 'red':
				return size;
			case 'green':
				return size * 2;
			default:
				return 0;
		}
	};

	constructor();
}

// 2026-12-08 (z, Firefox RFP fix): precomputed exact glyph widths (ASCII 32..126)
// from the four bitmap font sheets so FontDraw never depends on canvas.getImageData()
// (which Firefox privacy.resistFingerprinting randomizes).
FontDraw.STATIC_WIDTHS = {
	'font': [4,3,4,8,8,10,8,3,5,5,6,5,2,4,2,6,6,3,6,6,6,6,6,6,6,6,2,2,6,7,6,7,13,6,6,6,6,6,6,7,6,3,6,6,5,8,6,6,6,7,6,6,7,6,6,8,6,6,6,3,5,3,6,7,3,6,6,5,6,6,4,6,6,3,4,6,3,9,6,6,6,6,4,6,4,6,6,8,6,6,6,4,3,4,7],
	'font-normal': [14,3,7,13,6,12,9,4,5,5,8,10,3,5,3,6,7,5,7,7,8,7,7,6,7,7,4,4,11,10,10,7,16,8,7,7,7,6,6,6,7,4,6,8,6,10,7,7,7,7,7,6,7,7,7,10,8,8,7,5,1,4,10,11,5,6,6,6,6,6,4,6,6,3,5,6,3,10,6,6,6,6,4,6,4,6,6,9,6,6,6,6,4,6,11],
	'font-red': [14,3,7,13,6,12,9,3,6,5,8,10,3,5,3,6,7,5,7,7,8,8,7,6,7,7,5,4,11,10,10,7,16,8,7,7,7,6,6,6,7,4,6,8,6,10,7,7,7,7,7,6,7,7,7,10,8,8,7,5,6,4,9,11,4,6,6,6,6,6,4,6,6,3,5,6,3,10,6,6,6,6,4,6,4,6,6,9,6,5,6,6,4,8,14],
	'font-white': [4,3,4,8,8,10,8,3,5,5,6,5,2,4,2,6,6,3,6,6,6,6,6,6,6,6,2,2,6,7,6,7,13,6,6,6,6,6,6,7,6,3,6,6,5,8,6,6,6,7,6,6,7,6,6,8,6,6,6,3,5,3,6,7,3,6,6,5,6,6,4,6,6,3,4,6,3,9,6,6,6,6,4,6,4,6,6,8,6,6,6,4,3,4,7]
};

FontDraw._readbackBlocked = null;
FontDraw.canvasReadbackBlocked = function()
{
	if (FontDraw._readbackBlocked !== null)
		return FontDraw._readbackBlocked;
	try
	{
		var c = document.createElement('canvas');
		c.width = 2; c.height = 1;
		var ctx = c.getContext('2d');
		ctx.fillStyle = '#ff00ff';
		ctx.fillRect(0, 0, 2, 1);
		var d = ctx.getImageData(0, 0, 1, 1).data;
		FontDraw._readbackBlocked = !(d[0] === 255 && d[1] === 0 && d[2] === 255 && d[3] === 255);
	}
	catch (e)
	{
		FontDraw._readbackBlocked = true;
	}
	return FontDraw._readbackBlocked;
};

FontDraw.makeSvgDataUrl = function(text, size, fill, spriteColors, targetWidth)
{
	var s = String(text || '');
	var esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	var px = Math.max(9, Math.round(size * 0.62));
	var w = targetWidth ? Math.max(12, targetWidth) : Math.max(12, Math.ceil(s.length * px * 0.62) + 4);
	var rows = spriteColors || [fill || '#ffb020'];
	var h = size * rows.length;
	var fit = (s.length * px * 0.62 > w - 2)
		? ' textLength="' + Math.max(8, w - 2) + '" lengthAdjust="spacingAndGlyphs"'
		: '';
	var body = '';
	for (var i = 0; i < rows.length; ++i)
	{
		var y = i * size + Math.round(size * 0.76);
		body += '<text x="50%" y="' + y + '" text-anchor="middle" fill="' + rows[i] + '"' + fit +
			' font-family="Lucida Console,Monaco,monospace" font-weight="bold" font-size="' + px + 'px">' +
			esc + '</text>';
	}
	var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' + body + '</svg>';
	return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};
