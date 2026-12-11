'use strict';

/*
 * Progressive enhancement for the story/feedback form.
 * Without JavaScript the form still works: it POSTs form-encoded data to
 * /api/stories and the server redirects back here with ?submitted=…,
 * which is handled below. All user-supplied text is rendered with
 * textContent only — never innerHTML.
 */

(function () {
  var form = document.getElementById('story-form');
  if (!form) return;

  var statusEl = document.getElementById('form-status');
  var submitButton = document.getElementById('submit-button');
  var kindSelect = document.getElementById('field-kind');
  var kindHint = document.getElementById('kind-hint');
  var shareHint = document.getElementById('share-hint');
  var shareBox = document.getElementById('field-share');
  var formNote = document.getElementById('form-note');
  var messageField = document.getElementById('field-message');
  var messageCount = document.getElementById('message-count');
  var storyList = document.getElementById('story-list');
  var storyListStatus = document.getElementById('story-list-status');

  var FIELD_INPUTS = {
    name: 'field-name',
    email: 'field-email',
    kind: 'field-kind',
    message: 'field-message',
    sharePublicly: 'field-share',
  };
  var FIELD_ORDER = ['name', 'email', 'kind', 'message', 'sharePublicly'];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function showStatus(kind, message) {
    if (!statusEl) return;
    statusEl.dataset.kind = kind;
    statusEl.textContent = message;
    statusEl.hidden = false;
  }

  function setFieldError(key, message) {
    var input = document.getElementById(FIELD_INPUTS[key] || key);
    var errorEl = document.getElementById(key + '-error');
    if (!input || !errorEl) return;
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      input.setAttribute('aria-invalid', 'true');
    } else {
      errorEl.textContent = '';
      errorEl.hidden = true;
      input.removeAttribute('aria-invalid');
    }
  }

  function clearFieldErrors() {
    FIELD_ORDER.forEach(function (key) {
      setFieldError(key, null);
    });
  }

  function focusFirstInvalid(fields) {
    for (var i = 0; i < FIELD_ORDER.length; i++) {
      if (fields[FIELD_ORDER[i]]) {
        var input = document.getElementById(FIELD_INPUTS[FIELD_ORDER[i]]);
        if (input) input.focus();
        return;
      }
    }
  }

  function applyServerErrors(fields) {
    clearFieldErrors();
    Object.keys(fields || {}).forEach(function (key) {
      setFieldError(key, fields[key]);
    });
    focusFirstInvalid(fields || {});
  }

  function updateKindUI() {
    var isStory = kindSelect.value === 'story';
    if (kindHint) {
      kindHint.textContent = isStory
        ? 'Stories are published below with your name. Feedback is saved privately.'
        : 'Feedback is saved privately and never published on this site.';
    }
    if (shareHint) {
      shareHint.textContent = isStory
        ? 'Required for stories. Feedback stays private whether or not this box is ticked.'
        : 'Not needed for private feedback — it is never published either way.';
    }
    if (shareBox) {
      shareBox.required = isStory;
      if (!isStory) setFieldError('sharePublicly', null);
    }
    if (formNote) {
      formNote.textContent = isStory
        ? 'By publishing, your name and words appear on this page. Your email address never does.'
        : 'Your feedback is saved privately. Your email address is never published.';
    }
    if (submitButton) {
      submitButton.textContent = isStory ? 'Publish my story' : 'Send private feedback';
    }
  }

  function updateMessageCount() {
    if (messageCount && messageField) {
      messageCount.textContent = messageField.value.length + ' / 2,000';
    }
  }

  function validateClient(data) {
    var fields = {};
    if (!data.name || data.name.trim().length < 2) {
      fields.name = 'Please enter your name (at least 2 characters), or a pen name.';
    } else if (data.name.trim().length > 60) {
      fields.name = 'Please keep your name to 60 characters or fewer.';
    }
    if (data.email && (data.email.length > 254 || !EMAIL_RE.test(data.email.trim()))) {
      fields.email = 'That email address does not look valid — or leave it blank.';
    }
    if (data.kind !== 'story' && data.kind !== 'feedback') {
      fields.kind = 'Please choose whether this is a story to publish or private feedback.';
    }
    if (!data.message || data.message.trim().length < 20) {
      fields.message = 'Please write at least 20 characters.';
    } else if (data.message.trim().length > 2000) {
      fields.message = 'Please keep your message to 2,000 characters or fewer.';
    }
    if (data.kind === 'story' && !data.sharePublicly) {
      fields.sharePublicly = 'Stories are published on this site, so please tick the publish box — or choose Feedback to keep your message private.';
    }
    return fields;
  }

  /* Returning from the no-JavaScript POST/redirect/GET flow. */
  (function handleSubmittedParam() {
    var params = new URLSearchParams(window.location.search);
    var submitted = params.get('submitted');
    if (submitted !== 'story' && submitted !== 'feedback') return;
    showStatus(
      'success',
      submitted === 'story'
        ? 'Thank you — your story has been published below.'
        : 'Thank you — your feedback has been saved privately.'
    );
    params.delete('submitted');
    var clean = window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash;
    window.history.replaceState(null, '', clean);
  })();

  function formatDate(iso) {
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
    } catch (err) {
      return String(iso).slice(0, 10);
    }
  }

  function storyElement(story) {
    var li = document.createElement('li');
    var card = document.createElement('article');
    card.className = 'story-card';

    var heading = document.createElement('h3');
    heading.textContent = story.name || 'Anonymous';

    var body = document.createElement('p');
    String(story.message || '').split('\n').forEach(function (line, index, lines) {
      if (index > 0) body.appendChild(document.createElement('br'));
      body.appendChild(document.createTextNode(line));
    });

    var meta = document.createElement('p');
    meta.className = 'story-meta';
    meta.appendChild(document.createTextNode('Reader story'));
    var when = formatDate(story.createdAt);
    if (when) {
      meta.appendChild(document.createTextNode(' · Shared '));
      var time = document.createElement('time');
      time.dateTime = story.createdAt;
      time.textContent = when;
      meta.appendChild(time);
    }

    card.appendChild(heading);
    card.appendChild(body);
    card.appendChild(meta);
    li.appendChild(card);
    return li;
  }

  function renderStories(stories) {
    if (!storyList) return;
    storyList.replaceChildren();
    if (!stories.length) {
      var empty = document.createElement('li');
      empty.className = 'story-empty';
      empty.textContent = 'No stories have been shared yet — be the first to describe how social media has affected your life, for better or worse.';
      storyList.appendChild(empty);
      return;
    }
    stories.forEach(function (story) {
      storyList.appendChild(storyElement(story));
    });
  }

  function loadStories() {
    if (!storyList) return Promise.resolve();
    return fetch('/api/stories', { headers: { Accept: 'application/json' } })
      .then(function (response) {
        if (!response.ok) throw new Error('Stories request failed: ' + response.status);
        return response.json();
      })
      .then(function (payload) {
        renderStories(Array.isArray(payload.stories) ? payload.stories : []);
        if (storyListStatus) {
          storyListStatus.hidden = true;
          storyListStatus.textContent = '';
        }
      })
      .catch(function () {
        // Keep the server-rendered list; only explain that it may be stale.
        if (storyListStatus) {
          storyListStatus.textContent = 'Reader stories could not be refreshed — showing the list as loaded. Reload the page to try again.';
          storyListStatus.hidden = false;
        }
      });
  }

  form.addEventListener('input', function (event) {
    var key = Object.keys(FIELD_INPUTS).find(function (name) {
      return FIELD_INPUTS[name] === event.target.id;
    });
    if (key) setFieldError(key, null);
    updateMessageCount();
  });

  form.addEventListener('change', function (event) {
    if (event.target === kindSelect) {
      updateKindUI();
      setFieldError('kind', null);
    }
    if (event.target === shareBox) setFieldError('sharePublicly', null);
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();

    var data = {
      name: document.getElementById('field-name').value,
      email: document.getElementById('field-email').value,
      kind: kindSelect.value,
      message: messageField.value,
      sharePublicly: shareBox.checked,
    };

    var fields = validateClient(data);
    if (Object.keys(fields).length > 0) {
      applyServerErrors(fields);
      showStatus('error', 'Please fix the highlighted fields and try again.');
      return;
    }
    clearFieldErrors();

    var originalLabel = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = 'Sending…';

    fetch('/api/stories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(data),
    })
      .then(function (response) {
        return response.json().then(function (payload) {
          return { ok: response.ok, status: response.status, payload: payload };
        });
      })
      .then(function (result) {
        submitButton.disabled = false;
        submitButton.textContent = originalLabel;

        if (!result.ok) {
          var payloadError = (result.payload && result.payload.error) || {};
          if (payloadError.fields) {
            applyServerErrors(payloadError.fields);
            showStatus('error', payloadError.message || 'Please fix the highlighted fields and try again.');
          } else {
            showStatus('error', payloadError.message || 'Your submission could not be sent. Please try again.');
          }
          return;
        }

        var kind = result.payload.submission && result.payload.submission.kind;
        form.reset();
        updateKindUI();
        updateMessageCount();
        showStatus(
          'success',
          kind === 'story'
            ? 'Thank you — your story has been published below.'
            : 'Thank you — your feedback has been saved privately.'
        );
        if (kind === 'story') loadStories();
      })
      .catch(function () {
        submitButton.disabled = false;
        submitButton.textContent = originalLabel;
        showStatus('error', 'Your submission could not be sent. Check your connection and try again.');
      });
  });

  updateKindUI();
  updateMessageCount();
  loadStories();
})();
