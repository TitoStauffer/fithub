package com.fithub.adminwrongrole.interfaces;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** O papel da classe é o certo, mas o do método o troca por outro: o método abre /admin para o cliente. */
@RestController
@RequestMapping("/admin")
@PreAuthorize("hasRole('ADMIN')")
public class ReportController {

    @GetMapping("/reports")
    @PreAuthorize("hasRole('CLIENT')")
    public String reports() {
        return "";
    }
}
