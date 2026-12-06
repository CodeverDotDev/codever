<html>
<body>
${kcSanitize(msg("emailVerificationWelcomeHtml"))?no_esc}
${kcSanitize(msg("emailVerificationClickLinkHtml",link,  linkExpirationFormatter(linkExpiration)))?no_esc}
${kcSanitize(msg("emailVerificationTipHtml"))?no_esc}
${kcSanitize(msg("emailVerificationSincerelyHtml"))?no_esc}
${kcSanitize(msg("emailVerificationPsHtml"))?no_esc}
</body>
<footer>
    <div style="display:flex;justify-content: center;margin-top: 3rem;">
        <figure class="panel-image">
            <img src="https://www.codever.dev/assets/img/email/codever-logo-180x46.png" alt="Codever" width="180" height="46">
        </figure>
    </div>
</footer>
</html>
