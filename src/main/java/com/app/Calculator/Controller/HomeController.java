package com.app.Calculator.Controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

import lombok.extern.slf4j.Slf4j;






@Controller
@Slf4j
public class HomeController {

    @GetMapping({"/home", "/"})
    public String home() {
        log.info("Home page accessed");
        return "home_views/home";
    }

    @GetMapping("/emi_calculator")
    public String emiCalculator() {
        log.info("EMI Calculator page accessed");
        return "home_views/emi_calculator";
    }

    @GetMapping("/interest_calculator")
    public String interestCalculator() {
        log.info("Interest Calculator page accessed");
        return "home_views/interest_calculator";
    }   

    @GetMapping("/interest_rate_calculator")
    public String interestRateCalculator() {
        log.info("Interest Rate Calculator page accessed");
        return "home_views/interest_rate_calculator";
    }
    
    @GetMapping("/sip_calculator")
    public String sipCalculator() {
        log.info("SIP Calculator page accessed");
        return "home_views/sip_calculator";
    }

    @GetMapping("/fd_calculator")
    public String fdCalculator() {
        log.info("FD Calculator page accessed");
        return "home_views/fd_calculator";
    }

    @GetMapping("/chit_fund_calculator")
    public String chitFundCalculator() {
        log.info("Chit Fund Calculator page accessed");
        return "home_views/chit_calculator";
    }

    @GetMapping("/contact")
    public String contact() {
        log.info("Contact page accessed");
        return "home_views/contact";
    }

    @GetMapping("/test")
    public String Test() {
        return "home_views/test";
    }
    
    
    
    
}
