/* nb_editor */
(function () {
    'use strict';
    if (window.__nbEditorReady) return;
    window.__nbEditorReady = true;

/* Turndown 7.2.0 and turndown-plugin-gfm 1.0.2, MIT.
MIT License

Copyright (c) 2017 Dom Christie

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

MIT License

Copyright (c) 2017 Dom Christie

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
var TurndownService = (function () {
  'use strict';

  function extend (destination) {
    for (var i = 1; i < arguments.length; i++) {
      var source = arguments[i];
      for (var key in source) {
        if (source.hasOwnProperty(key)) destination[key] = source[key];
      }
    }
    return destination
  }

  function repeat (character, count) {
    return Array(count + 1).join(character)
  }

  function trimLeadingNewlines (string) {
    return string.replace(/^\n*/, '')
  }

  function trimTrailingNewlines (string) {
    // avoid match-at-end regexp bottleneck, see #370
    var indexEnd = string.length;
    while (indexEnd > 0 && string[indexEnd - 1] === '\n') indexEnd--;
    return string.substring(0, indexEnd)
  }

  var blockElements = [
    'ADDRESS', 'ARTICLE', 'ASIDE', 'AUDIO', 'BLOCKQUOTE', 'BODY', 'CANVAS',
    'CENTER', 'DD', 'DIR', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE',
    'FOOTER', 'FORM', 'FRAMESET', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER',
    'HGROUP', 'HR', 'HTML', 'ISINDEX', 'LI', 'MAIN', 'MENU', 'NAV', 'NOFRAMES',
    'NOSCRIPT', 'OL', 'OUTPUT', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD',
    'TFOOT', 'TH', 'THEAD', 'TR', 'UL'
  ];

  function isBlock (node) {
    return is(node, blockElements)
  }

  var voidElements = [
    'AREA', 'BASE', 'BR', 'COL', 'COMMAND', 'EMBED', 'HR', 'IMG', 'INPUT',
    'KEYGEN', 'LINK', 'META', 'PARAM', 'SOURCE', 'TRACK', 'WBR'
  ];

  function isVoid (node) {
    return is(node, voidElements)
  }

  function hasVoid (node) {
    return has(node, voidElements)
  }

  var meaningfulWhenBlankElements = [
    'A', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TH', 'TD', 'IFRAME', 'SCRIPT',
    'AUDIO', 'VIDEO'
  ];

  function isMeaningfulWhenBlank (node) {
    return is(node, meaningfulWhenBlankElements)
  }

  function hasMeaningfulWhenBlank (node) {
    return has(node, meaningfulWhenBlankElements)
  }

  function is (node, tagNames) {
    return tagNames.indexOf(node.nodeName) >= 0
  }

  function has (node, tagNames) {
    return (
      node.getElementsByTagName &&
      tagNames.some(function (tagName) {
        return node.getElementsByTagName(tagName).length
      })
    )
  }

  var rules = {};

  rules.paragraph = {
    filter: 'p',

    replacement: function (content) {
      return '\n\n' + content + '\n\n'
    }
  };

  rules.lineBreak = {
    filter: 'br',

    replacement: function (content, node, options) {
      return options.br + '\n'
    }
  };

  rules.heading = {
    filter: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],

    replacement: function (content, node, options) {
      var hLevel = Number(node.nodeName.charAt(1));

      if (options.headingStyle === 'setext' && hLevel < 3) {
        var underline = repeat((hLevel === 1 ? '=' : '-'), content.length);
        return (
          '\n\n' + content + '\n' + underline + '\n\n'
        )
      } else {
        return '\n\n' + repeat('#', hLevel) + ' ' + content + '\n\n'
      }
    }
  };

  rules.blockquote = {
    filter: 'blockquote',

    replacement: function (content) {
      content = content.replace(/^\n+|\n+$/g, '');
      content = content.replace(/^/gm, '> ');
      return '\n\n' + content + '\n\n'
    }
  };

  rules.list = {
    filter: ['ul', 'ol'],

    replacement: function (content, node) {
      var parent = node.parentNode;
      if (parent.nodeName === 'LI' && parent.lastElementChild === node) {
        return '\n' + content
      } else {
        return '\n\n' + content + '\n\n'
      }
    }
  };

  rules.listItem = {
    filter: 'li',

    replacement: function (content, node, options) {
      content = content
        .replace(/^\n+/, '') // remove leading newlines
        .replace(/\n+$/, '\n') // replace trailing newlines with just a single one
        .replace(/\n/gm, '\n    '); // indent
      var prefix = options.bulletListMarker + '   ';
      var parent = node.parentNode;
      if (parent.nodeName === 'OL') {
        var start = parent.getAttribute('start');
        var index = Array.prototype.indexOf.call(parent.children, node);
        prefix = (start ? Number(start) + index : index + 1) + '.  ';
      }
      return (
        prefix + content + (node.nextSibling && !/\n$/.test(content) ? '\n' : '')
      )
    }
  };

  rules.indentedCodeBlock = {
    filter: function (node, options) {
      return (
        options.codeBlockStyle === 'indented' &&
        node.nodeName === 'PRE' &&
        node.firstChild &&
        node.firstChild.nodeName === 'CODE'
      )
    },

    replacement: function (content, node, options) {
      return (
        '\n\n    ' +
        node.firstChild.textContent.replace(/\n/g, '\n    ') +
        '\n\n'
      )
    }
  };

  rules.fencedCodeBlock = {
    filter: function (node, options) {
      return (
        options.codeBlockStyle === 'fenced' &&
        node.nodeName === 'PRE' &&
        node.firstChild &&
        node.firstChild.nodeName === 'CODE'
      )
    },

    replacement: function (content, node, options) {
      var className = node.firstChild.getAttribute('class') || '';
      var language = (className.match(/language-(\S+)/) || [null, ''])[1];
      var code = node.firstChild.textContent;

      var fenceChar = options.fence.charAt(0);
      var fenceSize = 3;
      var fenceInCodeRegex = new RegExp('^' + fenceChar + '{3,}', 'gm');

      var match;
      while ((match = fenceInCodeRegex.exec(code))) {
        if (match[0].length >= fenceSize) {
          fenceSize = match[0].length + 1;
        }
      }

      var fence = repeat(fenceChar, fenceSize);

      return (
        '\n\n' + fence + language + '\n' +
        code.replace(/\n$/, '') +
        '\n' + fence + '\n\n'
      )
    }
  };

  rules.horizontalRule = {
    filter: 'hr',

    replacement: function (content, node, options) {
      return '\n\n' + options.hr + '\n\n'
    }
  };

  rules.inlineLink = {
    filter: function (node, options) {
      return (
        options.linkStyle === 'inlined' &&
        node.nodeName === 'A' &&
        node.getAttribute('href')
      )
    },

    replacement: function (content, node) {
      var href = node.getAttribute('href');
      if (href) href = href.replace(/([()])/g, '\\$1');
      var title = cleanAttribute(node.getAttribute('title'));
      if (title) title = ' "' + title.replace(/"/g, '\\"') + '"';
      return '[' + content + '](' + href + title + ')'
    }
  };

  rules.referenceLink = {
    filter: function (node, options) {
      return (
        options.linkStyle === 'referenced' &&
        node.nodeName === 'A' &&
        node.getAttribute('href')
      )
    },

    replacement: function (content, node, options) {
      var href = node.getAttribute('href');
      var title = cleanAttribute(node.getAttribute('title'));
      if (title) title = ' "' + title + '"';
      var replacement;
      var reference;

      switch (options.linkReferenceStyle) {
        case 'collapsed':
          replacement = '[' + content + '][]';
          reference = '[' + content + ']: ' + href + title;
          break
        case 'shortcut':
          replacement = '[' + content + ']';
          reference = '[' + content + ']: ' + href + title;
          break
        default:
          var id = this.references.length + 1;
          replacement = '[' + content + '][' + id + ']';
          reference = '[' + id + ']: ' + href + title;
      }

      this.references.push(reference);
      return replacement
    },

    references: [],

    append: function (options) {
      var references = '';
      if (this.references.length) {
        references = '\n\n' + this.references.join('\n') + '\n\n';
        this.references = []; // Reset references
      }
      return references
    }
  };

  rules.emphasis = {
    filter: ['em', 'i'],

    replacement: function (content, node, options) {
      if (!content.trim()) return ''
      return options.emDelimiter + content + options.emDelimiter
    }
  };

  rules.strong = {
    filter: ['strong', 'b'],

    replacement: function (content, node, options) {
      if (!content.trim()) return ''
      return options.strongDelimiter + content + options.strongDelimiter
    }
  };

  rules.code = {
    filter: function (node) {
      var hasSiblings = node.previousSibling || node.nextSibling;
      var isCodeBlock = node.parentNode.nodeName === 'PRE' && !hasSiblings;

      return node.nodeName === 'CODE' && !isCodeBlock
    },

    replacement: function (content) {
      if (!content) return ''
      content = content.replace(/\r?\n|\r/g, ' ');

      var extraSpace = /^`|^ .*?[^ ].* $|`$/.test(content) ? ' ' : '';
      var delimiter = '`';
      var matches = content.match(/`+/gm) || [];
      while (matches.indexOf(delimiter) !== -1) delimiter = delimiter + '`';

      return delimiter + extraSpace + content + extraSpace + delimiter
    }
  };

  rules.image = {
    filter: 'img',

    replacement: function (content, node) {
      var alt = cleanAttribute(node.getAttribute('alt'));
      var src = node.getAttribute('src') || '';
      var title = cleanAttribute(node.getAttribute('title'));
      var titlePart = title ? ' "' + title + '"' : '';
      return src ? '![' + alt + ']' + '(' + src + titlePart + ')' : ''
    }
  };

  function cleanAttribute (attribute) {
    return attribute ? attribute.replace(/(\n+\s*)+/g, '\n') : ''
  }

  /**
   * Manages a collection of rules used to convert HTML to Markdown
   */

  function Rules (options) {
    this.options = options;
    this._keep = [];
    this._remove = [];

    this.blankRule = {
      replacement: options.blankReplacement
    };

    this.keepReplacement = options.keepReplacement;

    this.defaultRule = {
      replacement: options.defaultReplacement
    };

    this.array = [];
    for (var key in options.rules) this.array.push(options.rules[key]);
  }

  Rules.prototype = {
    add: function (key, rule) {
      this.array.unshift(rule);
    },

    keep: function (filter) {
      this._keep.unshift({
        filter: filter,
        replacement: this.keepReplacement
      });
    },

    remove: function (filter) {
      this._remove.unshift({
        filter: filter,
        replacement: function () {
          return ''
        }
      });
    },

    forNode: function (node) {
      if (node.isBlank) return this.blankRule
      var rule;

      if ((rule = findRule(this.array, node, this.options))) return rule
      if ((rule = findRule(this._keep, node, this.options))) return rule
      if ((rule = findRule(this._remove, node, this.options))) return rule

      return this.defaultRule
    },

    forEach: function (fn) {
      for (var i = 0; i < this.array.length; i++) fn(this.array[i], i);
    }
  };

  function findRule (rules, node, options) {
    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (filterValue(rule, node, options)) return rule
    }
    return void 0
  }

  function filterValue (rule, node, options) {
    var filter = rule.filter;
    if (typeof filter === 'string') {
      if (filter === node.nodeName.toLowerCase()) return true
    } else if (Array.isArray(filter)) {
      if (filter.indexOf(node.nodeName.toLowerCase()) > -1) return true
    } else if (typeof filter === 'function') {
      if (filter.call(rule, node, options)) return true
    } else {
      throw new TypeError('`filter` needs to be a string, array, or function')
    }
  }

  /**
   * The collapseWhitespace function is adapted from collapse-whitespace
   * by Luc Thevenard.
   *
   * The MIT License (MIT)
   *
   * Copyright (c) 2014 Luc Thevenard <lucthevenard@gmail.com>
   *
   * Permission is hereby granted, free of charge, to any person obtaining a copy
   * of this software and associated documentation files (the "Software"), to deal
   * in the Software without restriction, including without limitation the rights
   * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   * copies of the Software, and to permit persons to whom the Software is
   * furnished to do so, subject to the following conditions:
   *
   * The above copyright notice and this permission notice shall be included in
   * all copies or substantial portions of the Software.
   *
   * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
   * THE SOFTWARE.
   */

  /**
   * collapseWhitespace(options) removes extraneous whitespace from an the given element.
   *
   * @param {Object} options
   */
  function collapseWhitespace (options) {
    var element = options.element;
    var isBlock = options.isBlock;
    var isVoid = options.isVoid;
    var isPre = options.isPre || function (node) {
      return node.nodeName === 'PRE'
    };

    if (!element.firstChild || isPre(element)) return

    var prevText = null;
    var keepLeadingWs = false;

    var prev = null;
    var node = next(prev, element, isPre);

    while (node !== element) {
      if (node.nodeType === 3 || node.nodeType === 4) { // Node.TEXT_NODE or Node.CDATA_SECTION_NODE
        var text = node.data.replace(/[ \r\n\t]+/g, ' ');

        if ((!prevText || / $/.test(prevText.data)) &&
            !keepLeadingWs && text[0] === ' ') {
          text = text.substr(1);
        }

        // `text` might be empty at this point.
        if (!text) {
          node = remove(node);
          continue
        }

        node.data = text;

        prevText = node;
      } else if (node.nodeType === 1) { // Node.ELEMENT_NODE
        if (isBlock(node) || node.nodeName === 'BR') {
          if (prevText) {
            prevText.data = prevText.data.replace(/ $/, '');
          }

          prevText = null;
          keepLeadingWs = false;
        } else if (isVoid(node) || isPre(node)) {
          // Avoid trimming space around non-block, non-BR void elements and inline PRE.
          prevText = null;
          keepLeadingWs = true;
        } else if (prevText) {
          // Drop protection if set previously.
          keepLeadingWs = false;
        }
      } else {
        node = remove(node);
        continue
      }

      var nextNode = next(prev, node, isPre);
      prev = node;
      node = nextNode;
    }

    if (prevText) {
      prevText.data = prevText.data.replace(/ $/, '');
      if (!prevText.data) {
        remove(prevText);
      }
    }
  }

  /**
   * remove(node) removes the given node from the DOM and returns the
   * next node in the sequence.
   *
   * @param {Node} node
   * @return {Node} node
   */
  function remove (node) {
    var next = node.nextSibling || node.parentNode;

    node.parentNode.removeChild(node);

    return next
  }

  /**
   * next(prev, current, isPre) returns the next node in the sequence, given the
   * current and previous nodes.
   *
   * @param {Node} prev
   * @param {Node} current
   * @param {Function} isPre
   * @return {Node}
   */
  function next (prev, current, isPre) {
    if ((prev && prev.parentNode === current) || isPre(current)) {
      return current.nextSibling || current.parentNode
    }

    return current.firstChild || current.nextSibling || current.parentNode
  }

  /*
   * Set up window for Node.js
   */

  var root = (typeof window !== 'undefined' ? window : {});

  /*
   * Parsing HTML strings
   */

  function canParseHTMLNatively () {
    var Parser = root.DOMParser;
    var canParse = false;

    // Adapted from https://gist.github.com/1129031
    // Firefox/Opera/IE throw errors on unsupported types
    try {
      // WebKit returns null on unsupported types
      if (new Parser().parseFromString('', 'text/html')) {
        canParse = true;
      }
    } catch (e) {}

    return canParse
  }

  function createHTMLParser () {
    var Parser = function () {};

    {
      if (shouldUseActiveX()) {
        Parser.prototype.parseFromString = function (string) {
          var doc = new window.ActiveXObject('htmlfile');
          doc.designMode = 'on'; // disable on-page scripts
          doc.open();
          doc.write(string);
          doc.close();
          return doc
        };
      } else {
        Parser.prototype.parseFromString = function (string) {
          var doc = document.implementation.createHTMLDocument('');
          doc.open();
          doc.write(string);
          doc.close();
          return doc
        };
      }
    }
    return Parser
  }

  function shouldUseActiveX () {
    var useActiveX = false;
    try {
      document.implementation.createHTMLDocument('').open();
    } catch (e) {
      if (root.ActiveXObject) useActiveX = true;
    }
    return useActiveX
  }

  var HTMLParser = canParseHTMLNatively() ? root.DOMParser : createHTMLParser();

  function RootNode (input, options) {
    var root;
    if (typeof input === 'string') {
      var doc = htmlParser().parseFromString(
        // DOM parsers arrange elements in the <head> and <body>.
        // Wrapping in a custom element ensures elements are reliably arranged in
        // a single element.
        '<x-turndown id="turndown-root">' + input + '</x-turndown>',
        'text/html'
      );
      root = doc.getElementById('turndown-root');
    } else {
      root = input.cloneNode(true);
    }
    collapseWhitespace({
      element: root,
      isBlock: isBlock,
      isVoid: isVoid,
      isPre: options.preformattedCode ? isPreOrCode : null
    });

    return root
  }

  var _htmlParser;
  function htmlParser () {
    _htmlParser = _htmlParser || new HTMLParser();
    return _htmlParser
  }

  function isPreOrCode (node) {
    return node.nodeName === 'PRE' || node.nodeName === 'CODE'
  }

  function Node (node, options) {
    node.isBlock = isBlock(node);
    node.isCode = node.nodeName === 'CODE' || node.parentNode.isCode;
    node.isBlank = isBlank(node);
    node.flankingWhitespace = flankingWhitespace(node, options);
    return node
  }

  function isBlank (node) {
    return (
      !isVoid(node) &&
      !isMeaningfulWhenBlank(node) &&
      /^\s*$/i.test(node.textContent) &&
      !hasVoid(node) &&
      !hasMeaningfulWhenBlank(node)
    )
  }

  function flankingWhitespace (node, options) {
    if (node.isBlock || (options.preformattedCode && node.isCode)) {
      return { leading: '', trailing: '' }
    }

    var edges = edgeWhitespace(node.textContent);

    // abandon leading ASCII WS if left-flanked by ASCII WS
    if (edges.leadingAscii && isFlankedByWhitespace('left', node, options)) {
      edges.leading = edges.leadingNonAscii;
    }

    // abandon trailing ASCII WS if right-flanked by ASCII WS
    if (edges.trailingAscii && isFlankedByWhitespace('right', node, options)) {
      edges.trailing = edges.trailingNonAscii;
    }

    return { leading: edges.leading, trailing: edges.trailing }
  }

  function edgeWhitespace (string) {
    var m = string.match(/^(([ \t\r\n]*)(\s*))(?:(?=\S)[\s\S]*\S)?((\s*?)([ \t\r\n]*))$/);
    return {
      leading: m[1], // whole string for whitespace-only strings
      leadingAscii: m[2],
      leadingNonAscii: m[3],
      trailing: m[4], // empty for whitespace-only strings
      trailingNonAscii: m[5],
      trailingAscii: m[6]
    }
  }

  function isFlankedByWhitespace (side, node, options) {
    var sibling;
    var regExp;
    var isFlanked;

    if (side === 'left') {
      sibling = node.previousSibling;
      regExp = / $/;
    } else {
      sibling = node.nextSibling;
      regExp = /^ /;
    }

    if (sibling) {
      if (sibling.nodeType === 3) {
        isFlanked = regExp.test(sibling.nodeValue);
      } else if (options.preformattedCode && sibling.nodeName === 'CODE') {
        isFlanked = false;
      } else if (sibling.nodeType === 1 && !isBlock(sibling)) {
        isFlanked = regExp.test(sibling.textContent);
      }
    }
    return isFlanked
  }

  var reduce = Array.prototype.reduce;
  var escapes = [
    [/\\/g, '\\\\'],
    [/\*/g, '\\*'],
    [/^-/g, '\\-'],
    [/^\+ /g, '\\+ '],
    [/^(=+)/g, '\\$1'],
    [/^(#{1,6}) /g, '\\$1 '],
    [/`/g, '\\`'],
    [/^~~~/g, '\\~~~'],
    [/\[/g, '\\['],
    [/\]/g, '\\]'],
    [/^>/g, '\\>'],
    [/_/g, '\\_'],
    [/^(\d+)\. /g, '$1\\. ']
  ];

  function TurndownService (options) {
    if (!(this instanceof TurndownService)) return new TurndownService(options)

    var defaults = {
      rules: rules,
      headingStyle: 'setext',
      hr: '* * *',
      bulletListMarker: '*',
      codeBlockStyle: 'indented',
      fence: '```',
      emDelimiter: '_',
      strongDelimiter: '**',
      linkStyle: 'inlined',
      linkReferenceStyle: 'full',
      br: '  ',
      preformattedCode: false,
      blankReplacement: function (content, node) {
        return node.isBlock ? '\n\n' : ''
      },
      keepReplacement: function (content, node) {
        return node.isBlock ? '\n\n' + node.outerHTML + '\n\n' : node.outerHTML
      },
      defaultReplacement: function (content, node) {
        return node.isBlock ? '\n\n' + content + '\n\n' : content
      }
    };
    this.options = extend({}, defaults, options);
    this.rules = new Rules(this.options);
  }

  TurndownService.prototype = {
    /**
     * The entry point for converting a string or DOM node to Markdown
     * @public
     * @param {String|HTMLElement} input The string or DOM node to convert
     * @returns A Markdown representation of the input
     * @type String
     */

    turndown: function (input) {
      if (!canConvert(input)) {
        throw new TypeError(
          input + ' is not a string, or an element/document/fragment node.'
        )
      }

      if (input === '') return ''

      var output = process.call(this, new RootNode(input, this.options));
      return postProcess.call(this, output)
    },

    /**
     * Add one or more plugins
     * @public
     * @param {Function|Array} plugin The plugin or array of plugins to add
     * @returns The Turndown instance for chaining
     * @type Object
     */

    use: function (plugin) {
      if (Array.isArray(plugin)) {
        for (var i = 0; i < plugin.length; i++) this.use(plugin[i]);
      } else if (typeof plugin === 'function') {
        plugin(this);
      } else {
        throw new TypeError('plugin must be a Function or an Array of Functions')
      }
      return this
    },

    /**
     * Adds a rule
     * @public
     * @param {String} key The unique key of the rule
     * @param {Object} rule The rule
     * @returns The Turndown instance for chaining
     * @type Object
     */

    addRule: function (key, rule) {
      this.rules.add(key, rule);
      return this
    },

    /**
     * Keep a node (as HTML) that matches the filter
     * @public
     * @param {String|Array|Function} filter The unique key of the rule
     * @returns The Turndown instance for chaining
     * @type Object
     */

    keep: function (filter) {
      this.rules.keep(filter);
      return this
    },

    /**
     * Remove a node that matches the filter
     * @public
     * @param {String|Array|Function} filter The unique key of the rule
     * @returns The Turndown instance for chaining
     * @type Object
     */

    remove: function (filter) {
      this.rules.remove(filter);
      return this
    },

    /**
     * Escapes Markdown syntax
     * @public
     * @param {String} string The string to escape
     * @returns A string with Markdown syntax escaped
     * @type String
     */

    escape: function (string) {
      return escapes.reduce(function (accumulator, escape) {
        return accumulator.replace(escape[0], escape[1])
      }, string)
    }
  };

  /**
   * Reduces a DOM node down to its Markdown string equivalent
   * @private
   * @param {HTMLElement} parentNode The node to convert
   * @returns A Markdown representation of the node
   * @type String
   */

  function process (parentNode) {
    var self = this;
    return reduce.call(parentNode.childNodes, function (output, node) {
      node = new Node(node, self.options);

      var replacement = '';
      if (node.nodeType === 3) {
        replacement = node.isCode ? node.nodeValue : self.escape(node.nodeValue);
      } else if (node.nodeType === 1) {
        replacement = replacementForNode.call(self, node);
      }

      return join(output, replacement)
    }, '')
  }

  /**
   * Appends strings as each rule requires and trims the output
   * @private
   * @param {String} output The conversion output
   * @returns A trimmed version of the ouput
   * @type String
   */

  function postProcess (output) {
    var self = this;
    this.rules.forEach(function (rule) {
      if (typeof rule.append === 'function') {
        output = join(output, rule.append(self.options));
      }
    });

    return output.replace(/^[\t\r\n]+/, '').replace(/[\t\r\n\s]+$/, '')
  }

  /**
   * Converts an element node to its Markdown equivalent
   * @private
   * @param {HTMLElement} node The node to convert
   * @returns A Markdown representation of the node
   * @type String
   */

  function replacementForNode (node) {
    var rule = this.rules.forNode(node);
    var content = process.call(this, node);
    var whitespace = node.flankingWhitespace;
    if (whitespace.leading || whitespace.trailing) content = content.trim();
    return (
      whitespace.leading +
      rule.replacement(content, node, this.options) +
      whitespace.trailing
    )
  }

  /**
   * Joins replacement to the current output with appropriate number of new lines
   * @private
   * @param {String} output The current conversion output
   * @param {String} replacement The string to append to the output
   * @returns Joined output
   * @type String
   */

  function join (output, replacement) {
    var s1 = trimTrailingNewlines(output);
    var s2 = trimLeadingNewlines(replacement);
    var nls = Math.max(output.length - s1.length, replacement.length - s2.length);
    var separator = '\n\n'.substring(0, nls);

    return s1 + separator + s2
  }

  /**
   * Determines whether an input can be converted
   * @private
   * @param {String|HTMLElement} input Describe this parameter
   * @returns Describe what it returns
   * @type String|Object|Array|Boolean|Number
   */

  function canConvert (input) {
    return (
      input != null && (
        typeof input === 'string' ||
        (input.nodeType && (
          input.nodeType === 1 || input.nodeType === 9 || input.nodeType === 11
        ))
      )
    )
  }

  return TurndownService;

}());

var turndownPluginGfm = (function (exports) {
'use strict';

var highlightRegExp = /highlight-(?:text|source)-([a-z0-9]+)/;

function highlightedCodeBlock (turndownService) {
  turndownService.addRule('highlightedCodeBlock', {
    filter: function (node) {
      var firstChild = node.firstChild;
      return (
        node.nodeName === 'DIV' &&
        highlightRegExp.test(node.className) &&
        firstChild &&
        firstChild.nodeName === 'PRE'
      )
    },
    replacement: function (content, node, options) {
      var className = node.className || '';
      var language = (className.match(highlightRegExp) || [null, ''])[1];

      return (
        '\n\n' + options.fence + language + '\n' +
        node.firstChild.textContent +
        '\n' + options.fence + '\n\n'
      )
    }
  });
}

function strikethrough (turndownService) {
  turndownService.addRule('strikethrough', {
    filter: ['del', 's', 'strike'],
    replacement: function (content) {
      return '~' + content + '~'
    }
  });
}

var indexOf = Array.prototype.indexOf;
var every = Array.prototype.every;
var rules = {};

rules.tableCell = {
  filter: ['th', 'td'],
  replacement: function (content, node) {
    return cell(content, node)
  }
};

rules.tableRow = {
  filter: 'tr',
  replacement: function (content, node) {
    var borderCells = '';
    var alignMap = { left: ':--', right: '--:', center: ':-:' };

    if (isHeadingRow(node)) {
      for (var i = 0; i < node.childNodes.length; i++) {
        var border = '---';
        var align = (
          node.childNodes[i].getAttribute('align') || ''
        ).toLowerCase();

        if (align) border = alignMap[align] || border;

        borderCells += cell(border, node.childNodes[i]);
      }
    }
    return '\n' + content + (borderCells ? '\n' + borderCells : '')
  }
};

rules.table = {
  // Only convert tables with a heading row.
  // Tables with no heading row are kept using `keep` (see below).
  filter: function (node) {
    return node.nodeName === 'TABLE' && isHeadingRow(node.rows[0])
  },

  replacement: function (content) {
    // Ensure there are no blank lines
    content = content.replace('\n\n', '\n');
    return '\n\n' + content + '\n\n'
  }
};

rules.tableSection = {
  filter: ['thead', 'tbody', 'tfoot'],
  replacement: function (content) {
    return content
  }
};

// A tr is a heading row if:
// - the parent is a THEAD
// - or if its the first child of the TABLE or the first TBODY (possibly
//   following a blank THEAD)
// - and every cell is a TH
function isHeadingRow (tr) {
  var parentNode = tr.parentNode;
  return (
    parentNode.nodeName === 'THEAD' ||
    (
      parentNode.firstChild === tr &&
      (parentNode.nodeName === 'TABLE' || isFirstTbody(parentNode)) &&
      every.call(tr.childNodes, function (n) { return n.nodeName === 'TH' })
    )
  )
}

function isFirstTbody (element) {
  var previousSibling = element.previousSibling;
  return (
    element.nodeName === 'TBODY' && (
      !previousSibling ||
      (
        previousSibling.nodeName === 'THEAD' &&
        /^\s*$/i.test(previousSibling.textContent)
      )
    )
  )
}

function cell (content, node) {
  var index = indexOf.call(node.parentNode.childNodes, node);
  var prefix = ' ';
  if (index === 0) prefix = '| ';
  return prefix + content + ' |'
}

function tables (turndownService) {
  turndownService.keep(function (node) {
    return node.nodeName === 'TABLE' && !isHeadingRow(node.rows[0])
  });
  for (var key in rules) turndownService.addRule(key, rules[key]);
}

function taskListItems (turndownService) {
  turndownService.addRule('taskListItems', {
    filter: function (node) {
      return node.type === 'checkbox' && node.parentNode.nodeName === 'LI'
    },
    replacement: function (content, node) {
      return (node.checked ? '[x]' : '[ ]') + ' '
    }
  });
}

function gfm (turndownService) {
  turndownService.use([
    highlightedCodeBlock,
    strikethrough,
    tables,
    taskListItems
  ]);
}

exports.gfm = gfm;
exports.highlightedCodeBlock = highlightedCodeBlock;
exports.strikethrough = strikethrough;
exports.tables = tables;
exports.taskListItems = taskListItems;

return exports;

}({}));



    var PACKS = [
        {
            name: '表情',
            items: [
                '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉', '😊',
                '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝',
                '🤗', '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏', '😒', '🙄',
                '😬', '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮', '🤧',
                '🥵', '🥶', '😵', '🤯', '🤠', '🥳', '😎', '🤓', '🧐', '😕', '🙁', '😮',
                '😯', '😲', '🥺', '😦', '😨', '😰', '😥', '😢', '😭', '😱', '😖', '😣',
                '😞', '😓', '😩', '😫', '🥱', '😤', '😡', '😠', '🤬', '😈', '💀', '💩',
                '🤡', '👻', '👽', '🤖', '😺', '😹', '😻', '😼', '😽', '🙀', '😿', '😾'
            ]
        },
        {
            name: '手势',
            items: [
                '👍', '👎', '👌', '🤌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆',
                '👇', '☝️', '✋', '🤚', '🖐️', '🖖', '👋', '🤝', '🙏', '💪', '🦾', '✍️',
                '💅', '👏', '🙌', '👐', '🤲', '👀', '🫶', '❤️', '🧡', '💛', '💚', '💙',
                '💜', '🤎', '🖤', '🤍', '💔', '❤️‍🔥', '💕', '💞', '💖', '💘', '💌', '💯'
            ]
        },
        {
            name: '符号',
            items: [
                '✨', '⭐', '🌟', '💫', '🔥', '💥', '💢', '💦', '💨', '🎉', '🎊', '🎁',
                '🏆', '🥇', '🎯', '🎈', '🎂', '🍰', '🍺', '🍻', '☕', '🍵', '🍎', '🍉',
                '🌹', '🌸', '🌻', '🍀', '🌈', '☀️', '⛅', '🌧️', '❄️', '⚡', '🌙', '🐶',
                '🐱', '🐼', '🐰', '🦊', '🐷', '🐔', '✅', '❌', '❗', '❓', '⚠️', '🔔',
                '💡', '📌', '🔍', '📖', '💰', '🎵', '🚀', '⏰', '🔗', '📎', '🛠️', '💻'
            ]
        },
        {
            name: '颜文字',
            type: 'text',
            items: [
                ['OωO', 'OwO'], ['|´・ω・)ノ', 'Hi'], ['ヾ(≧∇≦*)ゝ', '开心'], ['(☆ω☆)', '星星眼'],
                ['（╯‵□′）╯︵┴─┴', '掀桌'], ['￣﹃￣', '流口水'], ['(/ω＼)', '捂脸'], ['∠( ᐛ 」∠)＿', '给跪'],
                ['(๑•̀ㅁ•́ฅ)', '打招呼'], ['→_→', '斜眼'], ['୧(๑•̀⌄•́๑)૭', '加油'], ['٩(ˊᗜˋ*)و', '有木有'],
                ['(ノ°ο°)ノ', '前方高能'], ['(´இ皿இ｀)', '厚颜无耻'], ['⌇●﹏●⌇', '吓死宝宝'], ['(ฅ´ω`ฅ)', '已阅留爪'],
                ['(╯°A°)╯︵○○○', '去吧大师球'], ['φ(￣∇￣o)', '太萌惹'], ['ヾ(´･ ･｀｡)ノ"', '咦咦咦'], ['( ง ᵒ̌皿ᵒ̌)ง⁼³₌₃', '气呼呼'],
                ['(ó﹏ò｡)', '受到惊吓'], ['Σ(っ °Д °;)っ', '什么鬼'], ['( ,,´･ω･)ﾉ"(´っω･｀｡)', '摸摸头'], ['╮(╯▽╰)╭', '无奈'],
                ['o(*////▽////*)q', '脸红'], ['＞﹏＜', '委屈'], ['( ๑´•ω•) "(ㆆᴗㆆ)', '安慰'], ['(｡•ˇ‸ˇ•｡)', '不高兴']
            ]
        }
    ];

    var textareaOf = function (root) {
        var form = root.closest('form');
        return form ? form.querySelector('textarea[name="body"]') : null;
    };

    var fieldOf = function (root) {
        return root.parentElement && root.parentElement.matches('.nb-editor-field') ? root.parentElement : null;
    };

    var mount = function (root) {
        if (!root || !root.isConnected) return;
        var textarea = textareaOf(root);
        var label = textarea ? textarea.closest('label') : null;
        if (!label) return;
        var field = label.parentElement && label.parentElement.matches('.nb-editor-field') ? label.parentElement : null;
        if (!field) {
            field = document.createElement('div');
            field.className = 'nb-editor-field';
            label.before(field);
            field.appendChild(label);
        }
        if (root.parentElement !== field) field.appendChild(root);
        if (root.dataset.nbEditorDraft) offerDraft(root);
    };

    var dispatchInput = function (textarea) {
        textarea.dispatchEvent(new Event('input', {bubbles: true}));
    };

    var replaceRange = function (textarea, value, start, end, selectionStart, selectionEnd) {
        textarea.value = textarea.value.slice(0, start) + value + textarea.value.slice(end);
        textarea.focus();
        textarea.setSelectionRange(start + selectionStart, start + selectionEnd);
        dispatchInput(textarea);
    };

    var replaceSelection = function (textarea, value, selectionStart, selectionEnd) {
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        replaceRange(textarea, value, start, end, selectionStart, selectionEnd);
    };

    var selectedText = function (textarea) {
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        return textarea.value.slice(start, end);
    };

    var template = function (textarea, before, after, placeholder) {
        var content = selectedText(textarea) || placeholder;
        replaceSelection(textarea, before + content + after, before.length, before.length + content.length);
    };

    var linePrefix = function (textarea, prefix, placeholder, numbered) {
        var text = textarea.value;
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        // 行首标记要作用在整行上，光标停在行中间也不会把标记插进句子里。
        var lineStart = text.lastIndexOf('\n', start - 1) + 1;
        var lineEnd = text.indexOf('\n', end);
        if (lineEnd < 0) lineEnd = text.length;
        var content = text.slice(lineStart, lineEnd);
        if (content.trim() === '') content = placeholder;
        var lines = content.split('\n').map(function (line, index) {
            return numbered ? (index + 1) + '. ' + line : prefix + line;
        });
        var value = lines.join('\n');
        var head = numbered ? 3 : prefix.length;
        replaceRange(textarea, value, lineStart, lineEnd, head, value.length);
    };

    var insertBlock = function (textarea, block, selectionStart, selectionEnd) {
        var start = textarea.selectionStart || 0;
        var head = start > 0 && textarea.value[start - 1] !== '\n' ? '\n' : '';
        var value = head + block;
        replaceSelection(textarea, value, head.length + selectionStart, head.length + selectionEnd);
    };

    var dialogFinish = null;

    var closeDialog = function (value) {
        var finish = dialogFinish;
        dialogFinish = null;
        var dialog = document.getElementById('notify-modal');
        var body = document.getElementById('notify-modal-body');
        if (dialog) dialog.hidden = true;
        if (body) body.innerHTML = '';
        if (finish) finish(value);
    };

    // 复用「附件上传」插件已有的上传通道，不另建端点，站点后台配置的类型与大小限制自动生效。
    var attachmentTarget = function (textarea) {
        var form = textarea ? textarea.closest('form') : null;
        var uploader = form ? form.querySelector('.attachment-uploader[data-upload-url]') : null;
        var input = uploader ? uploader.querySelector('[data-attachment-input]') : null;
        if (!uploader || !input || input.disabled) return null;
        return {uploader: uploader, input: input};
    };

    var markdownUrl = function (markdown) {
        var match = /\]\(([^)\s]+)/.exec(String(markdown || ''));
        return match ? match[1] : '';
    };

    var uploadThroughAttachment = function (target, file, preserveMarkdown) {
        return new Promise(function (resolve, reject) {
            var stamp = Date.now();
            var named = new File([file], file.name || ('image-' + stamp + '.png'), {
                type: file.type || 'image/png',
                lastModified: stamp
            });
            var key = [named.name, named.size, named.lastModified].join('\u001f');
            var transfer = new DataTransfer();
            transfer.items.add(named);
            var settled = false;
            var observer = null;
            var timer = 0;
            var finish = function (fn, value) {
                if (settled) return;
                settled = true;
                if (observer) observer.disconnect();
                clearTimeout(timer);
                fn(value);
            };
            var inspect = function () {
                var items = target.uploader.querySelectorAll('.attachment-upload-item');
                for (var i = 0; i < items.length; i++) {
                    if ((items[i].dataset.attachmentKey || '') !== key) continue;
                    var state = items[i].dataset.state || '';
                    if (state === 'success') {
                        var markdown = String(items[i].dataset.markdown || '').trim();
                        var url = markdownUrl(markdown);
                        // 上传器根据实际文件格式决定图片或下载附件，不能把下载链接强制变成图片。
                        if (!url) finish(reject, new Error('missing-url'));
                        else if (preserveMarkdown) finish(resolve, markdown);
                        else if (markdown.indexOf('![') === 0) finish(resolve, url);
                        else finish(reject, new Error('not-image'));
                        return true;
                    }
                    if (state === 'error') { finish(reject, new Error('upload-failed')); return true; }
                }
                return false;
            };
            observer = new MutationObserver(function () { inspect(); });
            observer.observe(target.uploader, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['data-state', 'data-markdown']
            });
            timer = setTimeout(function () { finish(reject, new Error('timeout')); }, 60000);
            target.input.files = transfer.files;
            // 所有入口统一读取附件上传器中的原图开关。
            target.input.dispatchEvent(new Event('change', {bubbles: true}));
            inspect();
        });
    };

    var imageUploadRow = function (textarea, urlInput) {
        var target = attachmentTarget(textarea);
        // 没装或没权限用附件上传时，不显示这一行。
        if (!target) return null;
        var row = document.createElement('div');
        row.className = 'nb-editor-upload';
        var pick = document.createElement('label');
        pick.className = 'nb-editor-upload-pick';
        pick.textContent = '上传本地图片';
        var file = document.createElement('input');
        file.type = 'file';
        file.accept = 'image/*';
        file.hidden = true;
        var status = document.createElement('span');
        status.className = 'nb-editor-upload-status';
        file.addEventListener('change', function () {
            var picked = file.files && file.files[0];
            if (!picked) return;
            status.textContent = '正在上传……';
            pick.classList.add('is-busy');
            uploadThroughAttachment(target, picked).then(function (url) {
                urlInput.value = url;
                status.textContent = '上传完成，可直接确定插入';
            }).catch(function (error) {
                status.textContent = error && error.message === 'not-image' ? '文件已作为附件保存，未通过图片格式或尺寸检查；超大图片请开启下方“原图上传”后重试' : (error && error.message === 'timeout' ? '上传超时，请重试' : '上传失败，请换张图片试试');
            }).then(function () {
                pick.classList.remove('is-busy');
                file.value = '';
            });
        });
        pick.appendChild(file);
        row.append(pick, status);
        return row;
    };

    var openDialog = function (title, fields, decorate) {
        return new Promise(function (resolve) {
            var dialog = document.getElementById('notify-modal');
            var titleElement = document.getElementById('notify-modal-title');
            var body = document.getElementById('notify-modal-body');
            if (!dialog || !body) { resolve(null); return; }
            dialogFinish = resolve;
            if (titleElement) titleElement.textContent = title;
            body.innerHTML = '';
            var box = document.createElement('form');
            box.className = 'confirm-box';
            var inputs = {};
            fields.forEach(function (field) {
                var label = document.createElement('label');
                label.className = 'nb-editor-dialog-field';
                var caption = document.createElement('span');
                caption.textContent = field.label;
                var input = document.createElement(field.multiline ? 'textarea' : 'input');
                input.className = 'prompt-input';
                if (!field.multiline) input.type = field.type || 'text';
                else input.rows = field.rows || 7;
                input.value = field.value || '';
                if (field.inputmode) input.inputMode = field.inputmode;
                if (field.placeholder) input.placeholder = field.placeholder;
                input.autocomplete = 'off';
                inputs[field.name] = input;
                label.append(caption, input);
                box.appendChild(label);
            });
            if (decorate) decorate(box, inputs);
            var actions = document.createElement('div');
            actions.className = 'confirm-actions';
            var cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.className = 'btn alt';
            cancel.textContent = '取消';
            var confirm = document.createElement('button');
            confirm.type = 'submit';
            confirm.textContent = '确定';
            cancel.addEventListener('click', function () { closeDialog(null); });
            box.addEventListener('submit', function (event) {
                event.preventDefault();
                var values = {};
                Object.keys(inputs).forEach(function (name) { values[name] = inputs[name].value; });
                closeDialog(values);
            });
            actions.append(cancel, confirm);
            box.appendChild(actions);
            body.appendChild(box);
            dialog.hidden = false;
            var first = inputs[fields[0].name];
            if (first) { first.focus(); first.select(); }
        });
    };

    var insertFormula = function (textarea) {
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        var original = textarea.value;
        var selected = original.slice(start, end);
        return openDialog('插入公式', [{name: 'source', label: '公式内容', multiline: true,
            rows: 4, value: selected || 'E = mc^2'}], function (box, inputs) {
            var label = document.createElement('label');
            label.className = 'nb-editor-dialog-field';
            var caption = document.createElement('span');
            caption.textContent = '显示方式';
            var mode = document.createElement('select');
            mode.className = 'prompt-input';
            [['inline', '行内公式'], ['display', '独立公式']].forEach(function (item) {
                var option = document.createElement('option');
                option.value = item[0]; option.textContent = item[1];
                mode.appendChild(option);
            });
            inputs.mode = mode;
            label.append(caption, mode);
            box.prepend(label);
        }).then(function (values) {
            if (!values || textarea.value !== original) return;
            var source = String(values.source || '').trim();
            if (!source) return;
            textarea.focus();
            textarea.setSelectionRange(start, end);
            if (values.mode === 'display') {
                var block = '$$\n' + source + '\n$$\n';
                insertBlock(textarea, block, 3, 3 + source.length);
            } else {
                // Explicit delimiters also support formulas containing dollar signs.
                var formula = '\\(' + source.replace(/[\r\n]+/g, ' ') + '\\)';
                replaceSelection(textarea, formula, 2, formula.length - 2);
            }
        });
    };

    var insertLink = function (textarea) {
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        var label = textarea.value.slice(start, end) || '链接文字';
        return openDialog('插入链接', [{name: 'url', label: '链接地址', type: 'url', value: 'https://'}]).then(function (values) {
            if (!values) return;
            var target = String(values.url || '').trim();
            if (!target) return;
            replaceRange(textarea, '[' + label + '](' + target + ')', start, end, 1, 1 + label.length);
        });
    };

    var insertVideo = function (textarea, root, button) {
        if (button.disabled) return;
        if (root.dataset.nbEditorKind === 'reply') {
            window.alert('回帖不能插入视频，视频仅支持主题正文。');
            return;
        }
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        var original = textarea.value;
        openDialog('插入视频', [{name: 'share', label: '粘贴 HTTPS MP4 直链，或抖音、哔哩哔哩、YouTube 分享链接或文案'}]).then(function (values) {
            if (!values) return;
            var data = new FormData();
            data.append('share', values.share);
            data.append('kind', root.dataset.nbEditorKind || 'topic');
            var form = root.closest('form');
            var token = form && form.querySelector('input[name="_csrf"]');
            if (token) data.append('_csrf', token.value);
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
            var controller = new AbortController();
            var timer = setTimeout(function () { controller.abort(); }, 25000);
            fetch(root.dataset.nbEditorVideoUrl, {method: 'POST', body: data, credentials: 'same-origin', signal: controller.signal})
                .then(function (response) { return response.json(); })
                .then(function (result) {
                    var douyin = result.platform === 'douyin' && /^https:\/\/www\.douyin\.com\/video\/\d{15,22}$/.test(result.url || '');
                    var bilibili = result.platform === 'bilibili' && /^https:\/\/www\.bilibili\.com\/video\/(?:BV[0-9A-Za-z]{10,20}|av\d{1,20})$/.test(result.url || '');
                    var youtube = result.platform === 'youtube' && /^https:\/\/www\.youtube\.com\/watch\?v=[0-9A-Za-z_-]{11}$/.test(result.url || '');
                    var mp4 = result.platform === 'mp4' && /^https:\/\/[^\s<>"\[\]()]+\.mp4(?:\?[^\s<>"\[\]()#]*)?$/i.test(result.url || '');
                    if (!result.ok || (!douyin && !bilibili && !youtube && !mp4)) throw new Error(result.message || '解析失败，请重试');
                    if (textarea.value !== original) { start = textarea.selectionStart; end = textarea.selectionEnd; }
                    var marker = mp4 ? '[MP4视频]' : bilibili ? '[哔哩哔哩视频]' : (youtube ? '[YouTube视频]' : '[抖音视频]');
                    var text = '\n\n' + marker + '(' + result.url + ')\n\n';
                    replaceRange(textarea, text, start, end, text.length, text.length);
                })
                .catch(function (error) { window.alert(error.name === 'AbortError' ? '解析超时，请重试' : (error.message || '解析失败，请重试')); })
                .finally(function () { clearTimeout(timer); button.disabled = false; button.removeAttribute('aria-busy'); });
        });
    };

    var insertImage = function (textarea) {
        var start = textarea.selectionStart || 0;
        var end = textarea.selectionEnd || start;
        var selected = textarea.value.slice(start, end);
        return openDialog('插入图片', [
            {name: 'url', label: '图片地址', type: 'text', inputmode: 'url', placeholder: 'https://… 或 /app/upload/…', value: ''},
            {name: 'alt', label: '图片描述', value: selected || '图片描述'}
        ], function (box, inputs) {
            var row = imageUploadRow(textarea, inputs.url);
            if (row) box.appendChild(row);
        }).then(function (values) {
            if (!values) return;
            var target = String(values.url || '').trim();
            if (!/^(?:https?:\/\/|\/)/i.test(target)) {
                window.alert(target ? '图片地址必须是 http(s) 地址或站内以 / 开头的地址' : '请输入图片地址');
                return;
            }
            var alt = String(values.alt || '').trim() || '图片';
            replaceRange(textarea, '![' + alt + '](' + target + ')', start, end, 2, 2 + alt.length);
        });
    };

    var insertReplyVisible = function (textarea) {
        var selected = selectedText(textarea);
        return openDialog('插入回复可见内容', [{
            name: 'body',
            label: '回复后可见的内容（支持 Markdown）',
            multiline: true,
            value: selected
        }]).then(function (values) {
            if (!values) return;
            var content = String(values.body || '').trim();
            if (!content) return;
            var prefix = '[回复可见]\n';
            var block = prefix + content + '\n[/回复可见]\n';
            insertBlock(textarea, block, prefix.length, prefix.length + content.length);
        });
    };

    var buildPanel = function (root) {
        var panel = root.querySelector('.nb-editor-panel');
        if (panel) return panel;
        panel = document.createElement('div');
        panel.className = 'nb-editor-panel';
        panel.hidden = true;
        var title = document.createElement('div');
        title.className = 'nb-editor-panel-title';
        title.textContent = '点一下插入到正文';
        panel.appendChild(title);
        var lists = [];
        PACKS.forEach(function (pack, index) {
            var text = pack.type === 'text';
            var list = document.createElement('ul');
            list.className = 'nb-editor-items' + (text ? '' : ' nb-editor-items-emoji');
            list.hidden = index !== 0;
            pack.items.forEach(function (item) {
                var icon = text ? item[0] : item;
                var li = document.createElement('li');
                li.textContent = icon;
                li.title = text ? item[1] : icon;
                li.dataset.nbEditorInsert = icon;
                list.appendChild(li);
            });
            panel.appendChild(list);
            lists.push(list);
        });
        var tabs = document.createElement('div');
        tabs.className = 'nb-editor-tabs';
        PACKS.forEach(function (pack, index) {
            var tab = document.createElement('button');
            tab.type = 'button';
            tab.className = 'nb-editor-tab' + (index === 0 ? ' nb-editor-tab-active' : '');
            tab.textContent = pack.name;
            tab.addEventListener('click', function () {
                lists.forEach(function (list, i) { list.hidden = i !== index; });
                tabs.querySelectorAll('.nb-editor-tab').forEach(function (item, i) {
                    item.classList.toggle('nb-editor-tab-active', i === index);
                });
            });
            tabs.appendChild(tab);
        });
        panel.appendChild(tabs);
        root.appendChild(panel);
        return panel;
    };

    var openPanel = null;

    // 优先在工具栏上方弹出，上方放不下才翻到下方；始终夹在视口内。
    var layoutPanel = function () {
        if (!openPanel) return;
        var panel = openPanel.panel;
        var bar = openPanel.root.querySelector('.nb-editor-bar');
        if (!bar) return;
        var barRect = bar.getBoundingClientRect();
        var anchor = openPanel.button.getBoundingClientRect();
        var width = Math.min(360, Math.max(220, barRect.width));
        panel.style.width = width + 'px';
        var height = panel.offsetHeight;
        var left = Math.min(anchor.right - width, barRect.right - width);
        left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
        var above = barRect.top - height - 6;
        var top = above >= 8 ? above : Math.min(barRect.bottom + 6, window.innerHeight - height - 8);
        panel.style.left = Math.round(left) + 'px';
        panel.style.top = Math.round(Math.max(8, top)) + 'px';
    };

    var closePanels = function () {
        document.querySelectorAll('.nb-editor-panel').forEach(function (panel) { panel.hidden = true; });
        document.querySelectorAll('[data-nb-editor-emoji]').forEach(function (button) {
            button.classList.remove('nb-editor-btn-active');
        });
        openPanel = null;
    };

    window.addEventListener('resize', layoutPanel);
    window.addEventListener('scroll', layoutPanel, true);

    var previewBox = function (field) {
        var box = field.querySelector('.nb-editor-preview');
        if (box) return box;
        box = document.createElement('div');
        box.className = 'nb-editor-preview post-content';
        box.hidden = true;
        field.appendChild(box);
        return box;
    };

    // 缩进、无序标记、序号、序号后的分隔符、正文
    var LIST_RE = /^([ \t]*)(?:([-*])[ \t]+|(\d{1,9})([.)])[ \t]+)(.*)$/;

    var insideCodeFence = function (text, position) {
        var lines = text.slice(0, position).split('\n');
        var fences = 0;
        for (var i = 0; i < lines.length - 1; i++) {
            if (/^\s*```/.test(lines[i])) fences++;
        }
        return fences % 2 === 1;
    };

    var lineOffsets = function (lines) {
        var offsets = [];
        var position = 0;
        for (var i = 0; i < lines.length; i++) {
            offsets.push(position);
            position += lines[i].length + 1;
        }
        return offsets;
    };

    // 让光标所在的这一段有序列表在源码里也保持连续编号。
    var renumberOrderedList = function (textarea, caret) {
        var lines = textarea.value.split('\n');
        var offsets = lineOffsets(lines);
        var index = 0;
        for (var i = 0; i < lines.length; i++) {
            if (offsets[i] <= caret) index = i;
        }
        var current = LIST_RE.exec(lines[index]);
        if (!current || !current[3]) return caret;
        var start = index;
        var end = index;
        while (start > 0) {
            var above = LIST_RE.exec(lines[start - 1]);
            if (!above || !above[3]) break;
            start--;
        }
        while (end < lines.length - 1) {
            var below = LIST_RE.exec(lines[end + 1]);
            if (!below || !below[3]) break;
            end++;
        }
        var first = parseInt(LIST_RE.exec(lines[start])[3], 10);
        var delta = 0;
        var changed = false;
        for (var j = start; j <= end; j++) {
            var item = LIST_RE.exec(lines[j]);
            var next = item[1] + (first + j - start) + item[4] + ' ' + item[5];
            if (next === lines[j]) continue;
            if (offsets[j] < caret) delta += next.length - lines[j].length;
            lines[j] = next;
            changed = true;
        }
        if (!changed) return caret;
        textarea.value = lines.join('\n');
        return caret + delta;
    };

    var handleListEnter = function (event, textarea) {
        var start = textarea.selectionStart || 0;
        if (start !== (textarea.selectionEnd || start)) return;
        var value = textarea.value;
        if (insideCodeFence(value, start)) return;
        var lineStart = value.lastIndexOf('\n', start - 1) + 1;
        var lineEnd = value.indexOf('\n', start);
        if (lineEnd < 0) lineEnd = value.length;
        var line = value.slice(lineStart, lineEnd);
        var match = LIST_RE.exec(line);
        if (!match) return;
        // 光标还在标记里面时按普通换行处理。
        if (start < lineStart + (line.length - match[5].length)) return;
        event.preventDefault();
        if (match[5].trim() === '') {
            // 空列表项上回车表示结束这个列表。
            replaceRange(textarea, '', lineStart, lineEnd, 0, 0);
            return;
        }
        var marker = match[2] ? match[2] + ' ' : (parseInt(match[3], 10) + 1) + match[4] + ' ';
        var insert = '\n' + match[1] + marker;
        replaceRange(textarea, insert, start, start, insert.length, insert.length);
        if (!match[3]) return;
        var caret = renumberOrderedList(textarea, textarea.selectionStart || 0);
        textarea.setSelectionRange(caret, caret);
        dispatchInput(textarea);
    };

    var DRAFT_PREFIX = 'nb_editor:draft:v1:';
    var DRAFT_MAX = 200000;
    var draftTimers = new WeakMap();

    var draftStore = function () {
        try {
            var store = window.localStorage;
            if (!store) return null;
            var probe = DRAFT_PREFIX + 'probe';
            store.setItem(probe, '1');
            store.removeItem(probe);
            return store;
        } catch (error) {
            return null;
        }
    };

    var draftKey = function (root) {
        var scope = root.dataset.nbEditorDraft || '';
        return scope === '' ? '' : DRAFT_PREFIX + scope;
    };

    var draftMaxAge = function (root) {
        return Math.max(1, parseInt(root.dataset.nbEditorDraftDays || '7', 10) || 7) * 86400000;
    };

    // 顺手清掉过期草稿，避免 localStorage 里越攒越多。
    var pruneDrafts = function (store, maxAge, now) {
        var stale = [];
        for (var i = 0; i < store.length; i++) {
            var key = store.key(i);
            if (!key || key.indexOf(DRAFT_PREFIX) !== 0) continue;
            try {
                var saved = JSON.parse(store.getItem(key) || '{}');
                if (!saved.at || now - saved.at > maxAge) stale.push(key);
            } catch (error) {
                stale.push(key);
            }
        }
        stale.forEach(function (key) { store.removeItem(key); });
    };

    var dropDraft = function (root) {
        var store = draftStore();
        var key = draftKey(root);
        if (store && key) store.removeItem(key);
    };

    var draftTitleOf = function (root) {
        var textarea = textareaOf(root);
        var form = textarea ? textarea.closest('form') : null;
        return form ? form.querySelector('input[name="title"]') : null;
    };

    var saveDraft = function (root) {
        var store = draftStore();
        var key = draftKey(root);
        var textarea = textareaOf(root);
        if (!store || !key || !textarea) return;
        var text = textarea.value;
        var titleInput = draftTitleOf(root);
        var title = titleInput ? titleInput.value : '';
        if (text.trim() === '' && title.trim() === '') { store.removeItem(key); return; }
        if (text.length > DRAFT_MAX) text = text.slice(0, DRAFT_MAX);
        var record = JSON.stringify({text: text, title: titleInput ? title : undefined, at: Date.now()});
        try {
            store.setItem(key, record);
        } catch (error) {
            // 配额不足时先清过期草稿再试一次，仍失败就放弃，不打扰用户。
            try {
                pruneDrafts(store, draftMaxAge(root), Date.now());
                store.setItem(key, record);
            } catch (retryError) {}
        }
    };

    var scheduleDraft = function (root) {
        clearTimeout(draftTimers.get(root));
        draftTimers.set(root, setTimeout(function () { saveDraft(root); }, 500));
    };

    var draftAge = function (at) {
        var minutes = Math.floor((Date.now() - at) / 60000);
        if (minutes < 1) return '刚刚';
        if (minutes < 60) return minutes + ' 分钟前';
        var hours = Math.floor(minutes / 60);
        if (hours < 24) return hours + ' 小时前';
        return Math.floor(hours / 24) + ' 天前';
    };

    var offerDraft = function (root) {
        var store = draftStore();
        var key = draftKey(root);
        var textarea = textareaOf(root);
        var field = fieldOf(root);
        if (!store || !key || !textarea || !field) return;
        pruneDrafts(store, draftMaxAge(root), Date.now());
        var raw = store.getItem(key);
        if (!raw) return;
        var saved;
        try { saved = JSON.parse(raw); } catch (error) { store.removeItem(key); return; }
        var text = typeof saved.text === 'string' ? saved.text : '';
        var titleInput = draftTitleOf(root);
        var hasTitle = titleInput && typeof saved.title === 'string';
        var title = hasTitle ? saved.title : '';
        if (text === '' && title === '') return;
        if (text === textarea.value && (!hasTitle || title === titleInput.value)) return;
        if (field.querySelector('.nb-editor-draft')) return;
        var bar = document.createElement('div');
        bar.className = 'nb-editor-draft';
        var label = document.createElement('span');
        label.className = 'nb-editor-draft-text';
        label.textContent = '发现' + draftAge(saved.at || Date.now()) + '未发布的草稿';
        var restore = document.createElement('button');
        restore.type = 'button';
        restore.className = 'nb-editor-draft-action';
        restore.textContent = '恢复';
        var discard = document.createElement('button');
        discard.type = 'button';
        discard.className = 'nb-editor-draft-action';
        discard.textContent = '丢弃';
        restore.addEventListener('click', function () {
            textarea.value = text;
            if (hasTitle) { titleInput.value = title; dispatchInput(titleInput); }
            bar.remove();
            textarea.focus();
            dispatchInput(textarea);
        });
        discard.addEventListener('click', function () {
            store.removeItem(key);
            bar.remove();
        });
        bar.append(label, restore, discard);
        root.after(bar);
    };

    var previewTimers = new WeakMap();
    var previewState = new WeakMap();

    var previewMessage = function (box, text) {
        box.innerHTML = '';
        var line = document.createElement('p');
        line.className = 'nb-editor-preview-empty';
        line.textContent = text;
        box.appendChild(line);
    };

    // 预览一律由服务端渲染，保证所见即所得的那一栏和发布后的正文完全一致。
    var renderPreview = function (root) {
        var field = fieldOf(root);
        var textarea = textareaOf(root);
        var url = root.dataset.nbEditorPreviewUrl || '';
        if (!field || !textarea || !url) return;
        var box = previewBox(field);
        if (box.hidden) return;
        var text = textarea.value;
        var state = previewState.get(field) || {};
        if (state.text === text) return;
        state.text = text;
        if (state.controller) state.controller.abort();
        state.controller = null;
        previewState.set(field, state);
        if (text.trim() === '') {
            previewMessage(box, '还没有内容，写点什么就会显示在这里。');
            return;
        }
        var controller = window.AbortController ? new AbortController() : null;
        state.controller = controller;
        if (box.childElementCount === 0) previewMessage(box, '正在生成预览……');
        var form = root.closest('form');
        var token = form ? form.querySelector('input[name="_csrf"]') : null;
        var data = new FormData();
        data.append('body', text);
        data.append('topic_id', root.dataset.nbEditorTopic || '0');
        data.append('kind', root.dataset.nbEditorKind || 'topic');
        if (token) data.append('_csrf', token.value);
        var options = {method: 'POST', body: data, credentials: 'same-origin', headers: {'X-Requested-With': 'XMLHttpRequest'}};
        if (controller) options.signal = controller.signal;
        fetch(url, options)
            .then(function (response) { return response.json(); })
            .then(function (result) {
                if (box.hidden || previewState.get(field) !== state || state.controller !== controller) return;
                if (result && result.ok) { box.innerHTML = result.html || ''; renderMath(box); }
                else previewMessage(box, (result && result.message) || '预览失败，请稍后再试。');
            })
            .catch(function (error) {
                if (error && error.name === 'AbortError') return;
                if (!box.hidden) previewMessage(box, '预览失败，请稍后再试。');
            });
    };

    var schedulePreview = function (root) {
        var field = fieldOf(root);
        if (!field) return;
        clearTimeout(previewTimers.get(field));
        previewTimers.set(field, setTimeout(function () { renderPreview(root); }, 400));
    };

    var togglePreview = function (root, button) {
        var field = fieldOf(root);
        var textarea = textareaOf(root);
        if (!field || !textarea || !root.dataset.nbEditorPreviewUrl) return;
        var box = previewBox(field);
        var on = box.hidden;
        box.hidden = !on;
        field.classList.toggle('nb-editor-live', on);
        if (button) button.classList.toggle('nb-editor-btn-active', on);
        clearTimeout(previewTimers.get(field));
        if (on) {
            previewState.delete(field);
            renderPreview(root);
        }
        textarea.focus();
    };

    var toggleFullscreen = function (root, button) {
        var field = fieldOf(root);
        if (!field) return;
        var on = field.classList.toggle('nb-editor-full');
        if (button) button.classList.toggle('nb-editor-btn-active', on);
        var textarea = textareaOf(root);
        if (textarea) textarea.focus();
    };

    var formatMarkdown = function (text) {
        var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
        var output = [], fence = null, protectedBlock = '', previousKind = '';
        var blank = function () { if (output.length && output[output.length - 1] !== '') output.push(''); };
        var consumed = -1;
        var tableCells = function (line, separator) {
            var value = line.trim();
            if (separator === '|') {
                if (value[0] === '|') value = value.slice(1);
                if (value.slice(-1) === '|') value = value.slice(0, -1);
                if (/[`\\]/.test(value)) return null;
            }
            var cells = value.split(separator).map(function (cell) { return cell.trim(); });
            return cells.length >= 2 && cells.length <= 12 && cells.every(function (cell) { return cell !== ''; }) ? cells : null;
        };
        lines.forEach(function (line, index) {
            if (index <= consumed) return;
            if (fence) {
                output.push(line);
                var close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
                if (close && close[1][0] === fence[0] && close[1].length >= fence.length) { fence = null; previousKind = 'block'; }
                return;
            }
            if (protectedBlock) {
                output.push(line);
                if ((protectedBlock === 'math-dollar' && line.trim() === '$$') ||
                    (protectedBlock === 'math-bracket' && line.trim() === '\\]') ||
                    (protectedBlock === 'hidden' && /^\s*\[\/回复可见\]\s*$/.test(line)) ||
                    (protectedBlock === 'html' && /^\s*$/.test(line))) protectedBlock = '';
                previousKind = 'block';
                return;
            }
            if (line.trim() === '$$' || line.trim() === '\\[') {
                output.push(line);
                protectedBlock = line.trim() === '$$' ? 'math-dollar' : 'math-bracket';
                previousKind = 'block'; return;
            }
            if (/^\s*(?:\$\$.+\$\$|\\\[.+\\\])\s*$/.test(line)) {
                output.push(line); previousKind = 'block'; return;
            }
            var open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
            if (open) { blank(); output.push(line); fence = open[1]; previousKind = 'block'; return; }
            // Preserve indented code, HTML and protected-content blocks verbatim.
            if (/^(?: {4}|\t)/.test(line) || /^\s*(?:<|\[回复可见\])/.test(line)) {
                output.push(line);
                if (/^\s*\[回复可见\]\s*$/.test(line)) protectedBlock = 'hidden';
                else if (/^\s*</.test(line)) protectedBlock = 'html';
                previousKind = 'block'; return;
            }
            var headingLine = function (value) {
                return /^(?:[一二三四五六七八九十百]+[、．.]|第\s*\d+\s*步|核心亮点$|可用模型|\d+\.\s+[\u4e00-\u9fff])/.test(value.trim());
            };
            // Tables copied from rendered pages often arrive as one cell per line.
            var headers = [['特性', '说明'], ['字段', '含义'], ['配置项', '值'], ['参数', '说明'], ['名称', '说明']];
            var vertical = headers.some(function (pair) { return line.trim() === pair[0] && (lines[index + 1] || '').trim() === pair[1]; });
            if (vertical) {
                var pairs = [], cursor = index + 2;
                while (cursor + 1 < lines.length) {
                    var label = lines[cursor].trim(), value = lines[cursor + 1].trim();
                    if (!label || !value || label.length > 40 || headingLine(label) || headingLine(value) || /^[#>*\[<]/.test(label)) break;
                    pairs.push([label, value]); cursor += 2;
                }
                if (pairs.length >= 2) {
                    blank();
                    var escapeCell = function (cell) { return cell.replace(/\|/g, '\\|'); };
                    output.push('| ' + line.trim() + ' | ' + lines[index + 1].trim() + ' |', '| --- | --- |');
                    pairs.forEach(function (pair) { output.push('| ' + escapeCell(pair[0]) + ' | ' + escapeCell(pair[1]) + ' |'); });
                    consumed = cursor - 1; previousKind = 'block'; return;
                }
            }
            // Recognize complete JSON without altering any characters inside it.
            if (line.trim() === '{') {
                for (var jsonEnd = index + 1; jsonEnd < Math.min(lines.length, index + 200); jsonEnd++) {
                    if (lines[jsonEnd].trim() !== '}') continue;
                    var jsonText = lines.slice(index, jsonEnd + 1).join('\n');
                    try { JSON.parse(jsonText); } catch (error) { continue; }
                    blank(); output.push('```json', jsonText, '```');
                    consumed = jsonEnd; previousKind = 'block'; return;
                }
            }
            if (/^services:\s*$/.test(line)) {
                var yamlEnd = index + 1;
                while (yamlEnd < lines.length && (/^\s+\S/.test(lines[yamlEnd]) || lines[yamlEnd] === '')) yamlEnd++;
                blank(); output.push('```yaml', lines.slice(index, yamlEnd).join('\n').replace(/\n+$/, ''), '```');
                consumed = yamlEnd - 1; previousKind = 'block'; return;
            }
            if (/^(?:git (?:clone|pull)|cd |docker |docker-compose |curl |gzip )/.test(line)) {
                var shellEnd = index + 1, continued = /\\$/.test(line), shellQuote = /-d\s+'/.test(line) && !/'\s*$/.test(line);
                while (shellEnd < lines.length) {
                    var shellLine = lines[shellEnd];
                    if (!(continued || shellQuote || /^(?:git |cd |docker |docker-compose |curl |gzip |#\s)/.test(shellLine) || (shellLine === '' && /^#\s/.test(lines[shellEnd + 1] || '')))) break;
                    continued = /\\$/.test(shellLine);
                    if (/-d\s+'/.test(shellLine) && !/'\s*$/.test(shellLine)) shellQuote = true;
                    else if (shellQuote && /'\s*$/.test(shellLine)) shellQuote = false;
                    shellEnd++;
                }
                blank(); output.push('```bash', lines.slice(index, shellEnd).join('\n'), '```');
                consumed = shellEnd - 1; previousKind = 'block'; return;
            }
            // Convert consecutive, consistently delimited rows; do not infer columns from prose spaces.
            var separator = line.indexOf('\t') !== -1 ? '\t' : (line.indexOf('|') !== -1 ? '|' : '');
            if (separator && !/^(?: {4}|\t|\s*[>#])/.test(line)) {
                var first = tableCells(line, separator), rows = first ? [first] : [];
                var end = index + 1;
                while (first && end < lines.length && !/^(?: {4}|\t)/.test(lines[end])) {
                    var cells = tableCells(lines[end], separator);
                    if (!cells || cells.length !== first.length) break;
                    rows.push(cells); end++;
                }
                var hasDivider = rows.some(function (row) { return row.every(function (cell) { return /^:?-{3,}:?$/.test(cell); }); });
                if (rows.length >= 2 && hasDivider) {
                    lines.slice(index, end).forEach(function (row) { output.push(row); });
                    consumed = end - 1; previousKind = 'block'; return;
                }
                if (rows.length >= 2 && !hasDivider) {
                    blank();
                    var rowText = function (row) { return '| ' + row.map(function (cell) { return cell.replace(/\|/g, '\\|'); }).join(' | ') + ' |'; };
                    output.push(rowText(rows[0]));
                    output.push('| ' + rows[0].map(function () { return '---'; }).join(' | ') + ' |');
                    rows.slice(1).forEach(function (row) { output.push(rowText(row)); });
                    consumed = end - 1; previousKind = 'block'; return;
                }
            }
            if (!line.trim()) { blank(); previousKind = ''; return; }
            var formatted = line.replace(/[ \t]+$/, function (space) { return space.length >= 2 && !/\t/.test(space) ? '  ' : ''; });
            var kind = 'text';
            var headingText = formatted.trim();
            var sectionHeading = /^(?:[一二三四五六七八九十百]+[、．.]|第[一二三四五六七八九十百0-9]+[章节部分])\s*\S/.test(headingText);
            var labeledHeading = /^(?:核心亮点|可用模型（实测）|简介|概述|背景|安装|安装步骤|使用方法|使用说明|配置说明|注意事项|常见问题|总结|功能介绍|参数说明|对比|测试结果)[：:]?$/.test(headingText);
            var stepHeading = /^第\s*\d+\s*步[：:]|^\d+\.\s+[\u4e00-\u9fff]/.test(headingText);
            var firstTitle = output.length === 0 && headingText.length <= 32 && lines[index + 1] === '';
            if (headingText.length <= 48 && !/[。！？!?；;`\[\]<>|]/.test(headingText) &&
                !/^(?:[#>*+-]|https?:)/.test(headingText) && (sectionHeading || labeledHeading || stepHeading || firstTitle)) {
                formatted = (firstTitle ? '# ' : (stepHeading || labeledHeading ? '### ' : '## ')) + headingText; kind = 'heading';
            } else if (/^ {0,3}#{1,6}[ \t]+/.test(formatted)) {
                formatted = formatted.replace(/^ {0,3}(#{1,6})[ \t]+/, '$1 '); kind = 'heading';
            } else if (/^ {0,3}[-+*][ \t]+\S/.test(formatted)) {
                formatted = formatted.replace(/^( {0,3}[-+*])[ \t]+/, '$1 '); kind = 'list';
            } else if (/^ {0,3}\d+[.)][ \t]+\S/.test(formatted)) {
                formatted = formatted.replace(/^( {0,3}\d+[.)])[ \t]+/, '$1 '); kind = 'list';
            } else if (/^ {0,3}>/.test(formatted)) {
                formatted = formatted.replace(/^( {0,3}>)[ \t]*/, '$1 '); kind = 'quote';
            }
            if (kind === 'heading' || previousKind === 'heading' || previousKind === 'block' ||
                (kind === 'list' && previousKind === 'text') || (kind === 'quote' && previousKind === 'text')) blank();
            output.push(formatted); previousKind = kind;
        });
        while (output.length && output[0] === '') output.shift();
        while (output.length && output[output.length - 1] === '') output.pop();
        return output.join('\n');
    };

    var localFormat = function (root, textarea) {
        var original = textarea.value;
        var field = fieldOf(root);
        if (!original.trim()) { editorStatus(field, '请先输入正文', false); return; }
        var formatted = formatMarkdown(original);
        if (formatted === original) { editorStatus(field, '当前内容无需调整', false); return; }
        root.nbEditorAiUndo = {before: original, after: formatted};
        textarea.value = formatted;
        root.querySelector('[data-nb-editor-action="ai_undo"]').hidden = false;
        dispatchInput(textarea);
        editorStatus(field, '自动排版完成，可撤销排版', false);
    };

    var aiFormat = function (root, button, textarea) {
        var field = textarea.closest('.nb-editor-field');
        if (root.nbEditorAiBusy) return;
        if (button.dataset.nbEditorAction === 'ai_undo') {
            if (!root.nbEditorAiUndo || textarea.value !== root.nbEditorAiUndo.after) {
                editorStatus(field, '正文已修改，无法直接撤销排版', false); return;
            }
            textarea.value = root.nbEditorAiUndo.before;
            root.nbEditorAiUndo = null;
            button.hidden = true;
            textarea.dispatchEvent(new Event('input', {bubbles: true}));
            return;
        }
        var original = textarea.value;
        if (!original.trim()) { editorStatus(field, '请先输入正文', false); return; }
        var form = textarea.closest('form');
        var token = form && form.querySelector('input[name="_csrf"]');
        var data = new FormData();
        data.append('body', original);
        if (token) data.append('_csrf', token.value);
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, 55000);
        root.nbEditorAiBusy = true;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        editorStatus(field, 'AI 正在排版，请稍候…', true);
        fetch(root.dataset.nbEditorAiUrl, {method: 'POST', body: data, credentials: 'same-origin', signal: controller.signal})
            .then(function (response) { if (!response.ok) throw new Error('request'); return response.json(); })
            .then(function (result) {
                if (!result.ok || typeof result.body !== 'string' || !result.body.trim()) throw new Error('format');
                if (!textarea.isConnected || textarea.value !== original) {
                    editorStatus(field, '正文已修改，本次排版未覆盖内容，请重新排版', false); return;
                }
                if (result.body === original) { editorStatus(field, '当前内容无需调整', false); return; }
                root.nbEditorAiUndo = {before: original, after: result.body};
                textarea.value = result.body;
                root.querySelector('[data-nb-editor-action="ai_undo"]').hidden = false;
                textarea.dispatchEvent(new Event('input', {bubbles: true}));
                editorStatus(field, 'AI 排版完成，请检查内容；可撤销排版', false);
            })
            .catch(function () { editorStatus(field, 'AI 排版失败，原文已保留。请检查模型配置或稍后重试', false); })
            .finally(function () { clearTimeout(timer); root.nbEditorAiBusy = false; button.disabled = false; button.removeAttribute('aria-busy'); });
    };

    var applyAction = function (action, root, button) {
        var textarea = textareaOf(root);
        if (action === 'preview') { togglePreview(root, button); return; }
        if (action === 'fullscreen') { toggleFullscreen(root, button); return; }
        if (!textarea) return;
        if (action === 'auto_format') { localFormat(root, textarea); return; }
        if (action === 'ai_format' || action === 'ai_undo') { aiFormat(root, button, textarea); return; }
        switch (action) {
            case 'bold': template(textarea, '**', '**', '粗体文字'); break;
            case 'italic': template(textarea, '*', '*', '斜体文字'); break;
            case 'strike': template(textarea, '~~', '~~', '删除线文字'); break;
            case 'heading': linePrefix(textarea, '## ', '标题', false); break;
            case 'quote': linePrefix(textarea, '> ', '引用内容', false); break;
            case 'formula': insertFormula(textarea); break;
            case 'code': template(textarea, '`', '`', '代码'); break;
            case 'code_block': insertBlock(textarea, '```\n代码\n```\n', 4, 6); break;
            case 'ul': linePrefix(textarea, '- ', '列表项', false); break;
            case 'ol':
                linePrefix(textarea, '', '列表项', true);
                var olCaret = renumberOrderedList(textarea, textarea.selectionEnd || 0);
                if (olCaret !== (textarea.selectionEnd || 0)) { textarea.setSelectionRange(olCaret, olCaret); dispatchInput(textarea); }
                break;
            case 'link': insertLink(textarea); break;
            case 'image': insertImage(textarea); break;
            case 'video': insertVideo(textarea, root, button); break;
            case 'table': insertBlock(textarea, '| 表头 | 表头 |\n| --- | --- |\n| 内容 | 内容 |\n', 2, 4); break;
            case 'reply_visible': insertReplyVisible(textarea); break;
            case 'hr': insertBlock(textarea, '\n---\n\n', 1, 4); break;
        }
    };

    document.addEventListener('click', function (event) {
        var target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        if (dialogFinish) {
            var dialog = document.getElementById('notify-modal');
            if (target.closest('[data-modal-close]') || target === dialog) closeDialog(null);
        }
        var item = target.closest('[data-nb-editor-insert]');
        if (item) {
            var itemRoot = item.closest('.nb-editor');
            var itemTextarea = itemRoot ? textareaOf(itemRoot) : null;
            if (itemTextarea) {
                event.preventDefault();
                var value = item.dataset.nbEditorInsert || '';
                replaceSelection(itemTextarea, value, value.length, value.length);
                closePanels();
            }
            return;
        }
        var emoji = target.closest('[data-nb-editor-emoji]');
        if (emoji) {
            event.preventDefault();
            var emojiRoot = emoji.closest('.nb-editor');
            if (!emojiRoot) return;
            var panel = buildPanel(emojiRoot);
            var open = panel.hidden;
            closePanels();
            if (open) {
                panel.hidden = false;
                openPanel = {root: emojiRoot, panel: panel, button: emoji};
                layoutPanel();
                emoji.classList.add('nb-editor-btn-active');
            }
            return;
        }
        var button = target.closest('[data-nb-editor-action]');
        if (button) {
            var root = button.closest('.nb-editor');
            if (!root) return;
            event.preventDefault();
            applyAction(button.dataset.nbEditorAction || '', root, button);
            return;
        }
        if (!target.closest('.nb-editor-panel')) closePanels();
    });

    var mention = null, mentionSequence = 0;
    var closeMention = function () {
        mentionSequence++;
        if (mention) { if (mention.controller) mention.controller.abort(); mention.panel.remove(); }
        mention = null;
    };
    var mentionLayoutPending = false;
    var mentionCaretRect = function (area) {
        var rect = area.getBoundingClientRect(), style = window.getComputedStyle(area);
        var mirror = document.createElement('div');
        ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'textAlign', 'direction', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle'].forEach(function (key) { mirror.style[key] = style[key]; });
        mirror.style.position = 'fixed'; mirror.style.left = '0'; mirror.style.top = '0';
        mirror.style.visibility = 'hidden'; mirror.style.pointerEvents = 'none';
        mirror.style.boxSizing = 'border-box'; mirror.style.whiteSpace = area.wrap === 'off' ? 'pre' : 'pre-wrap';
        mirror.style.overflowWrap = 'break-word'; mirror.style.wordBreak = style.wordBreak;
        mirror.style.width = (area.clientWidth + parseFloat(style.borderLeftWidth || 0) + parseFloat(style.borderRightWidth || 0)) + 'px';
        mirror.textContent = area.value.slice(0, area.selectionStart);
        var marker = document.createElement('span'); marker.textContent = '\u200b'; mirror.appendChild(marker);
        document.body.appendChild(mirror);
        var point = marker.getBoundingClientRect(), origin = mirror.getBoundingClientRect();
        var lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
        var top = rect.top + point.top - origin.top - area.scrollTop;
        var left = rect.left + point.left - origin.left - area.scrollLeft;
        mirror.remove();
        top = Math.max(rect.top + area.clientTop, Math.min(top, rect.top + area.clientTop + area.clientHeight - lineHeight));
        return {left: left, top: top, bottom: top + lineHeight};
    };
    var layoutMention = function () {
        if (!mention) return;
        var caret = mentionCaretRect(mention.area), panel = mention.panel;
        var viewport = window.visualViewport;
        var viewTop = viewport ? viewport.offsetTop : 0;
        var viewLeft = viewport ? viewport.offsetLeft : 0;
        var viewBottom = viewTop + (viewport ? viewport.height : window.innerHeight);
        var viewRight = viewLeft + (viewport ? viewport.width : window.innerWidth);
        var below = Math.max(0, viewBottom - 12 - caret.bottom - 8);
        var above = Math.max(0, caret.top - 8 - viewTop - 12);
        panel.style.maxHeight = Math.min(360, Math.max(above, below)) + 'px';
        var desired = Math.min(360, panel.scrollHeight + 2);
        var useBelow = below >= desired || below >= above;
        panel.style.maxHeight = Math.min(360, useBelow ? below : above) + 'px';
        panel.style.left = Math.max(viewLeft + 12, Math.min(caret.left, viewRight - panel.offsetWidth - 12)) + 'px';
        panel.style.top = Math.max(viewTop + 12, useBelow ? caret.bottom + 8 : caret.top - 8 - panel.offsetHeight) + 'px';
    };
    var scheduleMentionLayout = function () {
        if (!mention || mentionLayoutPending) return;
        mentionLayoutPending = true;
        window.requestAnimationFrame(function () { mentionLayoutPending = false; layoutMention(); });
    };
    var mentionContext = function (area) {
        if (area.selectionStart !== area.selectionEnd) return null;
        var before = area.value.slice(0, area.selectionStart);
        var match = /@([^@\s]{0,64})$/.exec(before);
        return match ? {start: before.length - match[1].length - 1, end: before.length, query: match[1]} : null;
    };
    var selectMention = function (index) {
        var state = mention;
        if (!state || !state.users[index]) return;
        var context = mentionContext(state.area);
        if (!context || context.start !== state.context.start || context.query !== state.context.query) { closeMention(); return; }
        var name = state.users[index].username;
        var prefix = context.start > 0 && !/\s/.test(state.area.value.charAt(context.start - 1)) ? ' ' : '';
        var insertion = prefix + '@' + name + ' ';
        closeMention();
        state.area.focus();
        state.area.setSelectionRange(context.start, context.end);
        replaceSelection(state.area, insertion, insertion.length, insertion.length);
    };
    var updateMention = function (area) {
        var field = area.closest('.nb-editor-field'), root = field && field.querySelector('.nb-editor');
        var context = mentionContext(area);
        if (!root || !root.dataset.nbEditorMentionUrl || !context) { closeMention(); return; }
        closeMention();
        var panel = document.createElement('div');
        panel.className = 'modal-panel nb-editor-mentions';
        // Appearance comes from core classes; only floating geometry is editor-specific.
        panel.style.position = 'fixed'; panel.style.zIndex = '1200';
        panel.style.width = 'min(360px, calc(100vw - 24px))';
        panel.style.maxHeight = 'min(360px, calc(100dvh - 24px))';
        var head = document.createElement('div'); head.className = 'modal-head';
        var heading = document.createElement('strong');
        heading.textContent = context.query ? '搜索：' + context.query : '默认 @ 推荐'; head.appendChild(heading);
        var dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.className = 'modal-close';
        dismiss.textContent = '×'; dismiss.setAttribute('aria-label', '关闭 @ 推荐'); dismiss.addEventListener('click', closeMention); head.appendChild(dismiss);
        panel.appendChild(head);
        var body = document.createElement('div'); body.className = 'modal-body'; panel.appendChild(body);
        var results = document.createElement('ul'); results.className = 'post-list'; results.setAttribute('role', 'listbox'); results.setAttribute('aria-label', '@ 用户'); body.appendChild(results);
        var status = document.createElement('li'); status.className = 'empty-state'; status.textContent = '正在搜索…'; results.appendChild(status);
        var footer = document.createElement('div'); footer.className = 'post-meta'; footer.textContent = '↑↓ 选择 · Enter 确认 · Esc 关闭'; body.appendChild(footer);
        // Keep the floating panel outside forms so submit-button rules cannot resize its close button.
        document.body.appendChild(panel);
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var state = mention = {area: area, context: context, panel: panel, users: [], index: 0, controller: controller};
        layoutMention();
        var sequence = mentionSequence;
        var url = new URL(root.dataset.nbEditorMentionUrl, window.location.href); url.searchParams.set('q', context.query);
        fetch(url.toString(), controller ? {signal: controller.signal} : {}).then(function (response) {
            if (!response.ok) throw new Error(); return response.json();
        }).then(function (data) {
            if (mention !== state || sequence !== mentionSequence) return;
            if (!data.ok || !Array.isArray(data.users)) throw new Error();
            state.users = data.users; results.textContent = '';
            if (!state.users.length) { status.textContent = context.query ? '未找到用户' : '暂无默认推荐用户'; results.appendChild(status); }
            state.users.forEach(function (user, index) {
                var button = document.createElement('li'); button.className = 'post-item'; button.tabIndex = 0;
                button.setAttribute('role', 'option'); button.setAttribute('aria-selected', index === 0 ? 'true' : 'false');
                var avatar = document.createElement('span'); avatar.className = 'post-avatar'; avatar.innerHTML = user.avatar; button.appendChild(avatar);
                var main = document.createElement('span'); main.className = 'post-body'; button.appendChild(main);
                var label = document.createElement('span'); label.className = 'post-title'; var nameChars = Array.from(user.username);
                label.textContent = nameChars.length > 16 ? nameChars.slice(0, 16).join('') + '…' : user.username;
                label.title = user.username; button.setAttribute('aria-label', user.username); main.appendChild(label);
                var meta = document.createElement('span'); meta.className = 'post-meta'; main.appendChild(meta);
                if (user.group) { var group = document.createElement('span'); group.className = 'post-user-group'; group.textContent = user.group; meta.appendChild(group); }
                var selected = document.createElement('span'); selected.dataset.nbMentionSelected = '1';
                selected.textContent = index === 0 ? '✓' : ''; selected.setAttribute('aria-hidden', 'true'); meta.appendChild(selected);
                button.addEventListener('mousedown', function (event) { event.preventDefault(); });
                button.addEventListener('click', function () { selectMention(index); });
                button.addEventListener('keydown', function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectMention(index); } });
                results.appendChild(button);
            });
            layoutMention();
        }).catch(function () { if (mention === state) { results.textContent = ''; status.textContent = '搜索失败，请重新输入重试'; results.appendChild(status); layoutMention(); } });
    };
    document.addEventListener('input', function (event) {
        if (event.target.matches && event.target.matches('textarea[name="body"]') && !event.isComposing) updateMention(event.target);
    });
    document.addEventListener('compositionstart', closeMention);
    document.addEventListener('compositionend', function (event) { if (event.target.matches('textarea[name="body"]')) updateMention(event.target); });
    document.addEventListener('click', function (event) {
        if (mention && !mention.panel.contains(event.target)) {
            if (event.target === mention.area) updateMention(mention.area); else closeMention();
        }
    });
    document.addEventListener('keydown', function (event) {
        if (!mention || event.target !== mention.area || event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closeMention(); return; }
        if (['ArrowDown', 'ArrowUp', 'Enter'].indexOf(event.key) < 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { closeMention(); return; }
        if (event.key === 'Enter' && !mention.users.length) return;
        event.preventDefault(); event.stopImmediatePropagation();
        if (event.key === 'Enter') { selectMention(mention.index); return; }
        var count = mention.users.length;
        if (count) mention.index = (mention.index + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
        mention.panel.querySelectorAll('[role="option"]').forEach(function (row, index) { row.setAttribute('aria-selected', index === mention.index ? 'true' : 'false'); row.querySelector('[data-nb-mention-selected]').textContent = index === mention.index ? '✓' : ''; if (index === mention.index) row.scrollIntoView({block: 'nearest'}); });
    }, true);
    window.addEventListener('resize', scheduleMentionLayout);
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', scheduleMentionLayout);
        window.visualViewport.addEventListener('scroll', scheduleMentionLayout);
    }
    document.addEventListener('scroll', function (event) { if (mention && !mention.panel.contains(event.target)) scheduleMentionLayout(); }, true);

    document.addEventListener('input', function (event) {
        var target = event.target instanceof Element ? event.target : null;
        if (target && target.matches('input[name="title"]')) {
            var titleForm = target.closest('form');
            var body = titleForm ? titleForm.querySelector('textarea[name="body"]') : null;
            var titleField = body ? body.closest('.nb-editor-field') : null;
            var titleEditor = titleField ? titleField.querySelector('.nb-editor') : null;
            if (titleEditor && titleEditor.dataset.nbEditorDraft) scheduleDraft(titleEditor);
            return;
        }
        var textarea = target ? target.closest('textarea[name="body"]') : null;
        if (!textarea) return;
        var host = textarea.closest('.nb-editor-field');
        var editor = host ? host.querySelector('.nb-editor') : null;
        if (!editor) return;
        if (editor.dataset.nbEditorDraft) scheduleDraft(editor);
        if (host.classList.contains('nb-editor-live')) schedulePreview(editor);
    });

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') {
            if (dialogFinish) { closeDialog(null); return; }
            var full = document.querySelector('.nb-editor-field.nb-editor-full');
            if (full) {
                var root = full.querySelector('.nb-editor');
                if (root) toggleFullscreen(root, root.querySelector('[data-nb-editor-action="fullscreen"]'));
                return;
            }
            closePanels();
            return;
        }
        if (event.key !== 'Enter') return;
        // 中文输入法回车是在选词，不能当成换行处理。
        if (event.isComposing || event.keyCode === 229) return;
        var textarea = event.target instanceof Element ? event.target.closest('textarea[name="body"]') : null;
        var field = textarea ? textarea.closest('.nb-editor-field') : null;
        if (!field) return;
        if (event.ctrlKey || event.metaKey) {
            if (!field.querySelector('.nb-editor[data-nb-editor-hotkey]')) return;
            var form = textarea.closest('form');
            if (!form) return;
            event.preventDefault();
            var submit = form.querySelector('button[type="submit"]');
            if (submit) form.requestSubmit(submit);
            else form.requestSubmit();
            return;
        }
        if (event.shiftKey || event.altKey) return;
        handleListEnter(event, textarea);
    });

    document.addEventListener('submit', function (event) {
        var form = event.target instanceof Element ? event.target : null;
        var textarea = form ? form.querySelector('textarea[name="body"]') : null;
        var field = textarea ? textarea.closest('.nb-editor-field') : null;
        var root = field ? field.querySelector('.nb-editor') : null;
        if (!root) return;
        if (root.nbEditorTransfer) { event.preventDefault(); event.stopImmediatePropagation(); editorStatus(fieldOf(root), '图片正在转存，请完成后再发布', false); return; }
        if (!root.dataset.nbEditorDraft) return;
        clearTimeout(draftTimers.get(root));
        dropDraft(root);
    }, true);

    var statusTimers = new WeakMap();

    var editorStatus = function (field, text, sticky) {
        var bar = field.querySelector('.nb-editor-status');
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'nb-editor-status';
            var root = field.querySelector('.nb-editor');
            if (root) root.after(bar);
            else field.appendChild(bar);
        }
        bar.textContent = text;
        bar.hidden = false;
        clearTimeout(statusTimers.get(field));
        if (!sticky) statusTimers.set(field, setTimeout(function () { bar.hidden = true; }, 3000));
    };

    var pasteFileName = function (type, index, total) {
        var ext = ({'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp'})[String(type || '').toLowerCase()] || 'png';
        var now = new Date();
        var pad = function (value) { return String(value).length < 2 ? '0' + value : String(value); };
        var stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate())
            + '-' + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
        return 'paste-' + stamp + (total > 1 ? '-' + (index + 1) : '') + '.' + ext;
    };

    // 逐张上传：附件插件的 input.files 每次都会被整体替换，并发会互相顶掉。
    var uploadPastedFiles = function (target, files, index, done, failed) {
        if (index >= files.length) return Promise.resolve({markdown: done.join('\n'), ok: done.length, failed: failed});
        var name = pasteFileName(files[index].type, index, files.length);
        var named = new File([files[index]], name, {type: files[index].type || 'image/png'});
        return uploadThroughAttachment(target, named, true).then(function (markdown) {
            done.push(markdown);
        }).catch(function () {
            failed += 1;
        }).then(function () {
            return uploadPastedFiles(target, files, index + 1, done, failed);
        });
    };

    var replaceMarker = function (textarea, marker, markdown) {
        var index = textarea.value.indexOf(marker);
        if (index < 0) return;
        var before = textarea.value.slice(0, index);
        var after = textarea.value.slice(index + marker.length);
        var prefix = markdown !== '' && before !== '' && before.slice(-1) !== '\n' ? '\n' : '';
        var suffix = markdown !== '' && after !== '' && after.slice(0, 1) !== '\n' ? '\n' : '';
        var value = prefix + markdown + suffix;
        textarea.value = before + value + after;
        var caret = index + value.length;
        textarea.setSelectionRange(caret, caret);
        textarea.focus();
        dispatchInput(textarea);
    };

    var transferPastedImages = function (root, textarea, images) {
        if (!images.length) return;
        var field = fieldOf(root), completed = 0, failed = 0;
        root.nbEditorTransfer = (root.nbEditorTransfer || 0) + 1;
        var replaceUrl = function (marker, url) {
            var original = textarea.value;
            if (original.indexOf(marker) < 0) return;
            var start = textarea.selectionStart, end = textarea.selectionEnd;
            var adjust = function (position) {
                var offset = 0, at = original.indexOf(marker);
                while (at >= 0 && at < position) {
                    offset += at + marker.length <= position ? url.length - marker.length : url.length - (position - at);
                    at = original.indexOf(marker, at + marker.length);
                }
                return position + offset;
            };
            textarea.value = original.split(marker).join(url);
            textarea.setSelectionRange(adjust(start), adjust(end));
            if (root.nbEditorAiUndo && root.nbEditorAiUndo.after === original) root.nbEditorAiUndo.after = textarea.value;
            dispatchInput(textarea);
        };
        var chain = Promise.resolve();
        images.forEach(function (item, index) {
            chain = chain.then(function () {
                if (!textarea.isConnected || textarea.value.indexOf(item.marker) < 0) return;
                editorStatus(field, '正在转存图片 ' + (index + 1) + '/' + images.length, true);
                var data = new FormData();
                var form = textarea.closest('form'), token = form && form.querySelector('input[name="_csrf"]');
                if (token) data.append('_csrf', token.value);
                data.append('url', item.url);
                var controller = new AbortController();
                var timer = setTimeout(function () { controller.abort(); }, 30000);
                return fetch(root.dataset.nbEditorRemoteUrl, {method:'POST', body:data, credentials:'same-origin', signal:controller.signal})
                    .then(function (response) { if (!response.ok) throw new Error('download'); return response.json(); })
                    .then(function (result) {
                        if (!result.ok || !result.data || !result.type) throw new Error('download');
                        if (textarea.value.indexOf(item.marker) < 0) return null;
                        var binary = atob(result.data), bytes = new Uint8Array(binary.length);
                        for (var i=0; i<binary.length; i++) bytes[i]=binary.charCodeAt(i);
                        var ext = {'image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/webp':'webp'}[result.type];
                        if (!ext) throw new Error('type');
                        var target = attachmentTarget(textarea);
                        if (!target) throw new Error('uploader');
                        return uploadThroughAttachment(target, new File([bytes], 'paste-' + Date.now() + '-' + index + '.' + ext, {type:result.type}));
                    })
                    .then(function (url) { if (url) { completed++; replaceUrl(item.marker, url); } })
                    .catch(function () { failed++; replaceUrl(item.marker, item.url.replace(/[()]/g, function (c) { return c === '(' ? '%28' : '%29'; })); })
                    .finally(function () { clearTimeout(timer); });
            });
        });
        chain.finally(function () {
            root.nbEditorTransfer = Math.max(0, root.nbEditorTransfer - 1);
            editorStatus(field, '图片转存完成：' + completed + ' 张成功' + (failed ? '，' + failed + ' 张失败并保留原链接' : ''), false);
        });
    };

    // Preserve rich clipboard structure locally; image files stay with the upload handler.
    document.addEventListener('paste', function (event) {
        if (event.defaultPrevented || !event.clipboardData) return;
        var textarea = event.target instanceof Element ? event.target.closest('textarea[name="body"]') : null;
        var field = textarea ? textarea.closest('.nb-editor-field') : null;
        var root = field ? field.querySelector('.nb-editor') : null;
        if (!root || root.dataset.nbEditorPasteFormat !== '1') return;
        var items = event.clipboardData.items || [];
        for (var i = 0; i < items.length; i++) if (items[i].kind === 'file') return;
        var html = event.clipboardData.getData('text/html');
        if (!html || html.length > 1000000) return;
        try {
            // Template content is inert: pasted scripts, handlers and resources do not run.
            var template = document.createElement('template');
            template.innerHTML = html;
            template.content.querySelectorAll('script,style,iframe,object,embed,link,meta,base,form,input,button,svg').forEach(function (node) { node.remove(); });
            template.content.querySelectorAll('*').forEach(function (node) {
                Array.from(node.attributes).forEach(function (attribute) {
                    if (/^on/i.test(attribute.name) || /^(?:style|srcset)$/i.test(attribute.name)) node.removeAttribute(attribute.name);
                });
            });
            template.content.querySelectorAll('a,img').forEach(function (node) {
                var name = node.tagName === 'IMG' ? 'src' : 'href';
                var value = (node.getAttribute(name) || '').trim();
                var safe = /^(?:https?:\/\/|\/(?!\/)|#)/i.test(value) || (name === 'href' && /^mailto:/i.test(value));
                if (!safe || /[\u0000-\u0020]/.test(value)) node.removeAttribute(name);
            });
            if (!template.content.querySelector('h1,h2,h3,h4,h5,h6,table,ul,ol,pre,blockquote,strong,b,em,i,p,br,img')) return;
            template.content.querySelectorAll('table').forEach(function (table) {
                var rows = Array.from(table.rows).filter(function (row) { return row.closest('table') === table; });
                if (!rows.length || rows.length > 200) throw new Error('table-size');
                var grid = [], width = 0;
                rows.forEach(function (row, rowIndex) {
                    grid[rowIndex] = grid[rowIndex] || [];
                    var column = 0;
                    Array.from(row.cells).forEach(function (cell) {
                        while (grid[rowIndex][column]) column++;
                        var rowSpan = cell.rowSpan === 0 ? rows.length - rowIndex : cell.rowSpan;
                        var colSpan = cell.colSpan || 1;
                        rowSpan = Math.min(rowSpan, rows.length - rowIndex);
                        if (column + colSpan > 32) throw new Error('table-size');
                        for (var r = rowIndex; r < rowIndex + rowSpan; r++) {
                            grid[r] = grid[r] || [];
                            for (var c = column; c < column + colSpan; c++) {
                                if (grid[r][c]) throw new Error('table-overlap');
                                grid[r][c] = cell;
                            }
                        }
                        column += colSpan; width = Math.max(width, column);
                    });
                });
                var body = document.createElement('tbody');
                grid.forEach(function (cells, rowIndex) {
                    var row = document.createElement('tr');
                    for (var column = 0; column < width; column++) {
                        var cell = document.createElement(rowIndex === 0 ? 'th' : 'td');
                        if (cells[column]) {
                            var clone = cells[column].cloneNode(true);
                            clone.querySelectorAll('br').forEach(function (br) { br.replaceWith(document.createTextNode(' ')); });
                            while (clone.firstChild) cell.appendChild(clone.firstChild);
                        }
                        row.appendChild(cell);
                    }
                    body.appendChild(row);
                });
                // A bold wrapper around a block table produces dangling ** in Markdown.
                var parent = table.parentElement;
                while (parent && /^(STRONG|B)$/.test(parent.tagName) && parent.textContent.trim() === table.textContent.trim()) {
                    var outer = parent.parentElement;
                    parent.replaceWith(table); parent = outer;
                }
                table.replaceChildren(body);
            });
            var remoteImages = [], seenImages = {};
            if (root.dataset.nbEditorRemoteUrl && attachmentTarget(textarea)) {
                template.content.querySelectorAll('img[src]').forEach(function (image) {
                    var src = image.getAttribute('src');
                    if (!/^https?:\/\//i.test(src)) return;
                    var url;
                    try { url = new URL(src); } catch (error) { return; }
                    if (url.origin === location.origin) return;
                    if (seenImages[src]) { image.setAttribute('src', seenImages[src]); return; }
                    if (remoteImages.length >= 20) return;
                    var marker = '/nb-editor-transfer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
                    seenImages[src] = marker;
                    remoteImages.push({url:src, marker:marker});
                    root.nbEditorTransferUrls = root.nbEditorTransferUrls || {};
                    root.nbEditorTransferUrls[marker] = src.replace(/[()]/g, function (c) { return c === '(' ? '%28' : '%29'; });
                    image.setAttribute('src', marker);
                });
            }
            var converter = new TurndownService({headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-'});
            converter.use(turndownPluginGfm.gfm);
            var plain = event.clipboardData.getData('text/plain') || '';
            var plainFence = null, completeFence = false;
            plain.replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
                var fence = /^ {0,3}(`{3,}|~{3,})([\w-]*)\s*$/.exec(line);
                if (!fence) return;
                if (!plainFence) plainFence = fence[1];
                else if (!fence[2] && fence[1][0] === plainFence[0] && fence[1].length >= plainFence.length) {
                    completeFence = true; plainFence = null;
                }
            });
            var plainContainer = Array.from(template.content.querySelectorAll('*')).every(function (node) {
                return /^(P|DIV|SPAN|BR)$/.test(node.tagName);
            });
            // 有完整 Markdown 代码围栏的纯文本包装不能再次经过富文本转义。
            var markdown = completeFence && plainContainer ? plain : converter.turndown(template.content);
            if (!markdown.trim()) return;
            event.preventDefault();
            var before = textarea.value;
            var start = textarea.selectionStart, end = textarea.selectionEnd;
            if (start > 0 && before[start - 1] !== '\n') markdown = '\n\n' + markdown;
            if (end < before.length && before[end] !== '\n') markdown += '\n\n';
            replaceSelection(textarea, markdown, markdown.length, markdown.length);
            root.nbEditorAiUndo = {before: before, after: textarea.value};
            var undo = root.querySelector('[data-nb-editor-action="ai_undo"]');
            if (undo) undo.hidden = false;
            editorStatus(field, '已将粘贴内容转换为 Markdown，保留原有排版', false);
            transferPastedImages(root, textarea, remoteImages);
        } catch (error) {
            // Leave the default plain-text paste intact when conversion fails.
        }
    });

    document.addEventListener('paste', function (event) {
        var target = event.target instanceof Element ? event.target : null;
        var textarea = target ? target.closest('textarea[name="body"]') : null;
        var field = textarea ? textarea.closest('.nb-editor-field') : null;
        var root = field ? field.querySelector('.nb-editor') : null;
        if (!root || root.dataset.nbEditorPaste !== '1') return;
        // 独立的「粘贴图片上传」插件已经在处理时让给它，避免同一张图传两次。
        if (document.querySelector('[data-paste-image-upload-hint]')) return;
        var uploadTarget = attachmentTarget(textarea);
        if (!uploadTarget) return;
        var items = (event.clipboardData && event.clipboardData.items) || [];
        var files = [];
        for (var i = 0; i < items.length; i++) {
            if (items[i].kind !== 'file' || String(items[i].type || '').indexOf('image/') !== 0) continue;
            var blob = items[i].getAsFile();
            if (blob) files.push(blob);
        }
        if (!files.length) return;
        event.preventDefault();
        var marker = '<!-- nb-editor-upload:' + Date.now().toString(36) + Math.random().toString(36).slice(2) + ' -->';
        replaceSelection(textarea, marker, marker.length, marker.length);
        editorStatus(field, files.length > 1 ? '正在上传 ' + files.length + ' 张粘贴的图片……' : '正在上传粘贴的图片……', true);
        uploadPastedFiles(uploadTarget, files, 0, [], 0).then(function (result) {
            replaceMarker(textarea, marker, result.markdown);
            if (result.failed && !result.ok) editorStatus(field, '粘贴的图片上传失败', false);
            else if (result.failed) editorStatus(field, '已插入 ' + result.ok + ' 张，' + result.failed + ' 张上传失败', false);
            else editorStatus(field, '已插入 ' + result.ok + ' 张图片', false);
        });
    });

    var douyinRefreshButtons = typeof WeakSet === 'function' ? new WeakSet() : null;
    var mountDouyinRefresh = function (root) {
        var buttons = [];
        if (root && root.matches && root.matches('[data-nb-editor-douyin-refresh]')) buttons.push(root);
        if (root && root.querySelectorAll) root.querySelectorAll('[data-nb-editor-douyin-refresh]').forEach(function (button) { buttons.push(button); });
        buttons.forEach(function (button) {
            if (douyinRefreshButtons && douyinRefreshButtons.has(button)) return;
            if (douyinRefreshButtons) douyinRefreshButtons.add(button);
            button.addEventListener('click', function () {
                var wrapper = button.closest('.nb-editor-douyin');
                var frame = wrapper ? wrapper.querySelector('iframe') : null;
                if (!frame || !frame.parentNode) return;
                var replacement = frame.cloneNode(true);
                button.disabled = true;
                button.textContent = '正在刷新…';
                frame.replaceWith(replacement);
                window.setTimeout(function () {
                    button.disabled = false;
                    button.textContent = '如果黑屏请点击 刷新播放器';
                }, 900);
            });
        });
    };

    var mp4Players = new WeakSet();
    var mountMp4Players = function (root) {
        var players = [];
        if (root && root.matches && root.matches('.nb-editor-mp4')) players.push(root);
        if (root && root.querySelectorAll) root.querySelectorAll('.nb-editor-mp4').forEach(function (player) { players.push(player); });
        players.forEach(function (player) {
            if (mp4Players.has(player)) return;
            mp4Players.add(player);
            var video = player.querySelector('video');
            var button = player.querySelector('[data-nb-editor-mp4-play]');
            if (!video || !button) return;
            var label = button.querySelector('.nb-editor-mp4-cover-label');
            button.hidden = !video.paused;
            var restore = function () {
                button.hidden = false;
                button.disabled = false;
                label.textContent = '播放失败，点击重试';
                video.controls = true;
            };
            video.addEventListener('playing', function () {
                button.hidden = true;
                button.disabled = false;
                video.controls = true;
            });
            video.addEventListener('error', restore);
            button.addEventListener('click', function () {
                button.disabled = true;
                label.textContent = '正在加载…';
                if (video.error) video.load();
                try {
                    var playing = video.play();
                    if (playing && playing.catch) playing.catch(restore);
                } catch (error) { restore(); }
            });
        });
    };

    // Load only when a page contains formulas. SRI pins the official KaTeX release.
    var mathLibrary = null;
    var loadMath = function () {
        if (mathLibrary) return mathLibrary;
        mathLibrary = new Promise(function (resolve, reject) {
            var base = 'https://cdn.jsdelivr.net/npm/katex@0.19.0/dist/';
            var css = document.createElement('link');
            css.rel = 'stylesheet'; css.href = base + 'katex.min.css';
            css.integrity = 'sha384-3rdsX6e5mueWyoweR9NIVmtEsUkokpBT/0ALqKKIBMr9j4qhHkaIkAcGgsE6uVlp';
            css.crossOrigin = 'anonymous';
            var script = document.createElement('script');
            script.src = base + 'katex.min.js'; script.async = true;
            script.integrity = 'sha384-QFFtAGzvvj+bfgCGxXJlNZZR1nXEZgvG8tDLCCY1F19xl20WlfTYgguB4VcNdxYk';
            script.crossOrigin = 'anonymous';
            var loaded = 0;
            var timer = setTimeout(function () { reject(new Error('math-timeout')); }, 15000);
            var ready = function () { if (++loaded === 2) { clearTimeout(timer); resolve(window.katex); } };
            var failed = function () { clearTimeout(timer); reject(new Error('math-load')); };
            css.onload = ready; script.onload = ready;
            css.onerror = failed; script.onerror = failed;
            document.head.appendChild(css); document.head.appendChild(script);
        });
        return mathLibrary;
    };
    var renderMath = function (node) {
        var selector = '[data-nb-editor-math]:not([data-nb-editor-math-state])';
        var formulas = [];
        if (node.matches && node.matches(selector)) formulas.push(node);
        if (node.querySelectorAll) formulas = formulas.concat(Array.from(node.querySelectorAll(selector)));
        if (!formulas.length) return;
        formulas.forEach(function (element) { element.dataset.nbEditorMathState = 'pending'; });
        loadMath().then(function (katex) {
            formulas.forEach(function (element) {
                if (!element.isConnected) return;
                var source = element.textContent;
                try {
                    katex.render(source, element, {displayMode: element.dataset.nbEditorMath === 'display',
                        throwOnError: true, trust: false, strict: 'ignore', maxExpand: 1000, maxSize: 20});
                    element.dataset.nbEditorMathState = 'done';
                } catch (error) {
                    element.textContent = source;
                    element.dataset.nbEditorMathState = 'error';
                    element.title = '公式格式有误，已保留原文';
                }
            });
        }).catch(function () {
            formulas.forEach(function (element) {
                element.dataset.nbEditorMathState = 'error';
                element.title = '公式显示组件加载失败，已保留原文，请刷新重试';
            });
        });
    };

    var scan = function (node) {
        renderMath(node);
        if (node.matches && node.matches('[data-nb-editor]')) mount(node);
        if (node.querySelectorAll) node.querySelectorAll('[data-nb-editor]').forEach(mount);
        mountDouyinRefresh(node);
        mountMp4Players(node);
    };

    // 回帖由核心 Ajax 提交。成功后重新从服务端取当前主题的已授权 HTML，
    // 只替换已锁定的区块；绝不把正文或权限判断放到浏览器里。
    var unlockReplyVisible = function () {
        var locked = Array.prototype.slice.call(document.querySelectorAll('.nb-editor-reply-visible-locked'));
        if (!locked.length || !window.DOMParser) return;
        var url = window.location.href.replace(/#.*/, '');
        fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {'X-Requested-With': 'XMLHttpRequest'}})
            .then(function (response) {
                if (!response.ok) throw new Error('refresh-failed');
                return response.text();
            })
            .then(function (html) {
                var page = new DOMParser().parseFromString(html, 'text/html');
                var opened = page.querySelectorAll('.nb-editor-reply-visible-open');
                // 数量不符时不作猜测，保留服务端已经输出的锁定状态。
                if (opened.length !== locked.length) return;
                locked.forEach(function (block, index) {
                    block.replaceWith(document.importNode(opened[index], true));
                });
            })
            .catch(function () {});
    };

    document.addEventListener('bbs1:reply-saved', function () {
        unlockReplyVisible();
    });

    scan(document);
    if (document.body && window.MutationObserver) {
        new MutationObserver(function (mutations) {
            mutations.forEach(function (mutation) {
                mutation.addedNodes.forEach(function (node) {
                    if (node.nodeType === 1) scan(node);
                });
            });
        }).observe(document.body, {childList: true, subtree: true});
    }
}());
